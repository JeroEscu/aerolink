import { Injectable, Logger } from '@nestjs/common';
import { CorreoService } from '../correo/correo.service';
import { plantillaPasabordo } from '../correo/plantillas/pasabordo';
import { nombreArchivoPasabordo, PasabordoService } from './pasabordo.service';

/**
 * Correos del pasabordo (CK8, CK9, plan §5.3 y §7): uno por viajero confirmado,
 * a su `correo_pasabordo`, con el PDF adjunto. Se genera y se envía después del
 * COMMIT y en segundo plano: ni el PDF ni el correo alargan los bloqueos, y si
 * algo falla el check-in sigue confirmado (solo se registra, sin datos personales).
 */
@Injectable()
export class CorreosCheckinService {
  private readonly logger = new Logger(CorreosCheckinService.name);
  private readonly pendientes = new Set<Promise<void>>();

  constructor(
    private readonly pasabordo: PasabordoService,
    private readonly correo: CorreoService,
  ) {}

  /** Lanza la generación y el envío de los pasabordos de estos tiquetes, sin esperarlos. */
  enviarPasabordos(idsTiquete: string[]): void {
    const tarea = this.procesar(idsTiquete).finally(() =>
      this.pendientes.delete(tarea),
    );
    this.pendientes.add(tarea);
  }

  /** Para las pruebas: espera a que terminen los envíos en curso. */
  async esperarPendientes(): Promise<void> {
    await Promise.all([...this.pendientes]);
  }

  private async procesar(idsTiquete: string[]): Promise<void> {
    for (const id of idsTiquete) {
      try {
        const datos = await this.pasabordo.datosPasabordo(id);
        if (!datos) {
          throw new Error('Sin check-in confirmado');
        }
        const pdf = await this.pasabordo.generarPdf(datos);
        this.correo.enviar({
          para: datos.correoPasabordo,
          ...plantillaPasabordo({
            pasajero: datos.pasajero,
            codigoReserva: datos.codigoReserva,
            vuelo: {
              codigo: datos.codigoVuelo,
              origen: datos.origen,
              destino: datos.destino,
              salida: datos.salida,
            },
            silla: datos.silla,
            horaEmbarque: datos.horaEmbarque,
          }),
          adjuntos: [{ nombre: nombreArchivoPasabordo(datos), contenido: pdf }],
        });
      } catch {
        // CK9: el check-in sigue confirmado; el viajero no recibe el correo.
        this.logger.error('No se pudo generar o enviar un pasabordo.');
      }
    }
  }
}
