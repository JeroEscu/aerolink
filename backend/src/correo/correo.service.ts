import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Archivo adjunto de un correo (el pasabordo en PDF, CK9). */
export interface AdjuntoCorreo {
  nombre: string;
  contenido: Buffer;
}

export interface CorreoParaEnviar {
  para: string;
  asunto: string;
  html: string;
  adjuntos?: AdjuntoCorreo[];
}

/** Esperas entre intentos (ms). Las pruebas las sustituyen por ceros. */
export const ESPERAS_CORREO = 'ESPERAS_CORREO';
const ESPERAS_POR_DEFECTO = [2000, 10000, 30000];

const URL_BREVO = 'https://api.brevo.com/v3/smtp/email';

/**
 * Envío de correos en segundo plano. `enviar` vuelve al
 * instante y nunca lanza: los fallos se registran sin la clave de la API.
 */
@Injectable()
export class CorreoService {
  private readonly logger = new Logger(CorreoService.name);
  private readonly enMemoria: CorreoParaEnviar[] = [];
  private readonly pendientes = new Set<Promise<void>>();
  private readonly esperas: number[];

  constructor(
    private readonly config: ConfigService,
    @Optional() @Inject(ESPERAS_CORREO) esperas?: number[],
  ) {
    this.esperas = esperas ?? ESPERAS_POR_DEFECTO;
  }

  /** Lanza el envío sin esperarlo. */
  enviar(correo: CorreoParaEnviar): void {
    const tarea = this.procesar(correo)
      .catch(() => this.logger.error('No se pudo enviar un correo.'))
      .finally(() => this.pendientes.delete(tarea));
    this.pendientes.add(tarea);
  }

  /** Para las pruebas: espera a que terminen los envíos en curso. */
  async esperarPendientes(): Promise<void> {
    await Promise.all([...this.pendientes]);
  }

  /** Modo `memoria`: último correo enviado. */
  ultimoCorreo(): CorreoParaEnviar | undefined {
    return this.enMemoria[this.enMemoria.length - 1];
  }

  /** Modo `memoria`: todos los correos enviados (para las pruebas). */
  correosEnMemoria(): readonly CorreoParaEnviar[] {
    return this.enMemoria;
  }

  /** Modo `memoria`: vacía los correos guardados. */
  limpiar(): void {
    this.enMemoria.length = 0;
  }

  private async procesar(correo: CorreoParaEnviar): Promise<void> {
    switch (this.config.getOrThrow<string>('MAIL_MODE')) {
      case 'memoria':
        this.enMemoria.push(correo);
        return;
      case 'consola':
        // Solo a la terminal, nunca a archivos de log. De los adjuntos, solo el nombre.
        process.stdout.write(
          `\n--- Correo (modo consola) ---\nPara: ${correo.para}\nAsunto: ${correo.asunto}\n${correo.html}\n${this.lineaAdjuntos(correo)}-----------------------------\n`,
        );
        return;
      default:
        if (correo.para.trim().toLowerCase().endsWith('@example.test')) {
          // Direcciones de prueba (seed:demo): no se envían y no se registran.
          this.logger.log('Correo omitido: dominio de prueba');
          return;
        }
        await this.enviarPorBrevo(correo);
    }
  }

  /** «Adjuntos: a.pdf, b.pdf» con salto de línea, o vacío si no hay. Nunca el contenido. */
  private lineaAdjuntos(correo: CorreoParaEnviar): string {
    return correo.adjuntos?.length
      ? `Adjuntos: ${correo.adjuntos.map((a) => a.nombre).join(', ')}\n`
      : '';
  }

  private async enviarPorBrevo(correo: CorreoParaEnviar): Promise<void> {
    const intentos = this.esperas.length + 1;
    let ultimoMotivo = '';
    for (let intento = 1; intento <= intentos; intento++) {
      try {
        const respuesta = await fetch(URL_BREVO, {
          method: 'POST',
          headers: {
            'api-key': this.config.getOrThrow<string>('BREVO_API_KEY'),
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({
            sender: {
              email: this.config.getOrThrow<string>('BREVO_SENDER_EMAIL'),
              name: this.config.getOrThrow<string>('BREVO_SENDER_NAME'),
            },
            to: [{ email: correo.para }],
            subject: correo.asunto,
            htmlContent: correo.html,
            ...(correo.adjuntos?.length
              ? {
                  attachment: correo.adjuntos.map((a) => ({
                    name: a.nombre,
                    content: a.contenido.toString('base64'),
                  })),
                }
              : {}),
          }),
        });
        if (respuesta.ok) {
          return;
        }
        ultimoMotivo = `Brevo respondió ${respuesta.status}`;
      } catch {
        ultimoMotivo = 'error de red';
      }
      if (intento < intentos) {
        await new Promise((r) => setTimeout(r, this.esperas[intento - 1]));
      }
    }
    // Nunca se incluye la clave de la API en el registro.
    this.logger.error(
      `No se pudo enviar el correo "${correo.asunto}" tras ${intentos} intentos (${ultimoMotivo}).`,
    );
  }
}
