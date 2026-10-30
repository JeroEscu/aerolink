import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { TipoNoticia } from '../common/enums/tipo-noticia.enum';
import { CorreoService } from '../correo/correo.service';
import { plantillaNoticia } from '../correo/plantillas/noticia';
import { HoraVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  contenidoNoticiaVuelo,
  formatearPesos,
  textoSalida,
  tituloNoticiaVuelo,
} from './plantillas-noticia';

/** Datos de un vuelo nuevo que necesitan la noticia y el correo. */
export interface DatosNoticiaVuelo {
  codigoVuelo: number;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  /** Dígitos del costo de económica. */
  costoEconomica: string;
}

/** Publicación de noticias (P5) y aviso por correo a los suscritos (P7). */
@Injectable()
export class NoticiasService {
  private readonly logger = new Logger(NoticiasService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  /** Guarda la noticia VUELO dentro de la transacción de quien llama (B2.1, B2.2). */
  async publicarVuelo(
    manager: EntityManager,
    datos: DatosNoticiaVuelo,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO noticia (tipo, titulo, contenido, codigo_vuelo)
       VALUES ($1, $2, $3, $4)`,
      [
        TipoNoticia.VUELO,
        tituloNoticiaVuelo(datos.origen, datos.destino),
        contenidoNoticiaVuelo(datos.salida, datos.costoEconomica),
        datos.codigoVuelo,
      ],
    );
  }

  /**
   * Correo a cada cliente ACTIVO suscrito, uno por destinatario y en segundo
   * plano (P7). Nunca lanza: un fallo se registra y la noticia queda publicada.
   */
  async notificarVueloNuevo(datos: DatosNoticiaVuelo): Promise<void> {
    try {
      const destinatarios: { correo: string }[] = await this.dataSource.query(
        `SELECT u.correo
         FROM usuario u
         JOIN cliente c ON c.id_cliente = u.id_usuario
         WHERE u.tipo = 'CLIENTE' AND u.estado = 'ACTIVO'
           AND u.eliminado = false AND c.suscrito_noticias = true`,
      );
      const base = this.config
        .getOrThrow<string>('FRONTEND_URL')
        .replace(/\/+$/, '');
      const { asunto, html } = plantillaNoticia({
        origen: datos.origen,
        destino: datos.destino,
        salida: textoSalida(datos.salida),
        desde: `Desde ${formatearPesos(datos.costoEconomica)}`,
        urlVuelo: `${base}/vuelos/${datos.codigoVuelo}`,
        urlPerfil: `${base}/perfil`,
      });
      for (const { correo } of destinatarios) {
        this.correo.enviar({ para: correo, asunto, html });
      }
    } catch {
      this.logger.error(
        `No se pudo avisar por correo del vuelo ${datos.codigoVuelo}.`,
      );
    }
  }
}
