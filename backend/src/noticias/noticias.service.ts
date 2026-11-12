import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { TipoNoticia } from '../common/enums/tipo-noticia.enum';
import { CorreoService } from '../correo/correo.service';
import { plantillaNoticia } from '../correo/plantillas/noticia';
import { plantillaNoticiaCancelacion } from '../correo/plantillas/noticia-cancelacion';
import { plantillaNoticiaPromocion } from '../correo/plantillas/noticia-promocion';
import { efectivamenteProgramado } from '../vuelos/dominio/estado-efectivo';
import { fechaHoraColombia, HoraVuelo } from '../vuelos/dominio/hora-vuelo';
import { PaginaNoticiasDto } from './dto/pagina-noticias.dto';
import {
  contenidoNoticiaCancelacion,
  contenidoNoticiaPromocion,
  contenidoNoticiaVuelo,
  formatearPesos,
  textoSalida,
  tituloNoticiaCancelacion,
  tituloNoticiaPromocion,
  tituloNoticiaVuelo,
} from './plantillas-noticia';

export const TAMANO_PAGINA_NOTICIAS = 10;

/** Datos de un vuelo nuevo que necesitan la noticia y el correo. */
export interface DatosNoticiaVuelo {
  codigoVuelo: number;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  /** Dígitos del costo de económica. */
  costoEconomica: string;
}

/** Datos de una promoción nueva que necesitan la noticia y el correo. */
export interface DatosNoticiaPromocion {
  idPromocion: string;
  codigoVuelo: number;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  porcentaje: number;
}

/** Datos de una cancelación por fuerza mayor que necesitan la noticia y el correo. */
export interface DatosNoticiaCancelacion {
  codigoVuelo: number;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  /** Motivo ya recortado (10 a 300 caracteres). */
  motivo: string;
}

/** Publicación de noticias (P5) y aviso por correo a los suscritos (P7). */
@Injectable()
export class NoticiasService {
  private readonly logger = new Logger(NoticiasService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
    private readonly almacenamiento: AlmacenamientoService,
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

  /** Guarda la noticia PROMOCION dentro de la transacción de quien llama (P5). */
  async publicarPromocion(
    manager: EntityManager,
    datos: DatosNoticiaPromocion,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO noticia (tipo, titulo, contenido, codigo_vuelo, id_promocion)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        TipoNoticia.PROMOCION,
        tituloNoticiaPromocion(datos.origen, datos.destino),
        contenidoNoticiaPromocion(
          datos.porcentaje,
          datos.codigoVuelo,
          datos.salida,
        ),
        datos.codigoVuelo,
        datos.idPromocion,
      ],
    );
  }

  /** Guarda la noticia CANCELACION dentro de la transacción de quien llama (P5). */
  async publicarCancelacion(
    manager: EntityManager,
    datos: DatosNoticiaCancelacion,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO noticia (tipo, titulo, contenido, codigo_vuelo)
       VALUES ($1, $2, $3, $4)`,
      [
        TipoNoticia.CANCELACION,
        tituloNoticiaCancelacion(datos.codigoVuelo),
        contenidoNoticiaCancelacion(
          datos.origen,
          datos.destino,
          datos.salida,
          datos.motivo,
        ),
        datos.codigoVuelo,
      ],
    );
  }

  /**
   * Actualiza título y contenido de la noticia VUELO del vuelo dentro de la
   * transacción de quien llama. No toca `fecha_publicacion` ni envía correo.
   */
  async actualizarVuelo(
    manager: EntityManager,
    datos: DatosNoticiaVuelo,
  ): Promise<void> {
    await manager.query(
      `UPDATE noticia SET titulo = $1, contenido = $2
       WHERE codigo_vuelo = $3 AND tipo = $4`,
      [
        tituloNoticiaVuelo(datos.origen, datos.destino),
        contenidoNoticiaVuelo(datos.salida, datos.costoEconomica),
        datos.codigoVuelo,
        TipoNoticia.VUELO,
      ],
    );
  }

  /**
   * Correo a cada cliente ACTIVO suscrito, uno por destinatario y en segundo
   * plano (P7). Nunca lanza: un fallo se registra y la noticia queda publicada.
   */
  async notificarVueloNuevo(datos: DatosNoticiaVuelo): Promise<void> {
    try {
      const destinatarios = await this.destinatarios();
      const { urlVuelo, urlPerfil } = this.enlaces(datos.codigoVuelo);
      const { asunto, html } = plantillaNoticia({
        origen: datos.origen,
        destino: datos.destino,
        salida: textoSalida(datos.salida),
        desde: `Desde ${formatearPesos(datos.costoEconomica)}`,
        urlVuelo,
        urlPerfil,
      });
      for (const correo of destinatarios) {
        this.correo.enviar({ para: correo, asunto, html });
      }
    } catch {
      this.logger.error(
        `No se pudo avisar por correo del vuelo ${datos.codigoVuelo}.`,
      );
    }
  }

  /**
   * Correo de la promoción a cada cliente ACTIVO suscrito (P7), mismos
   * destinatarios que el del vuelo. Nunca lanza: la promoción ya está creada.
   */
  async notificarPromocion(datos: DatosNoticiaPromocion): Promise<void> {
    try {
      const destinatarios = await this.destinatarios();
      const { urlVuelo, urlPerfil } = this.enlaces(datos.codigoVuelo);
      const { asunto, html } = plantillaNoticiaPromocion({
        origen: datos.origen,
        destino: datos.destino,
        porcentaje: datos.porcentaje,
        salida: textoSalida(datos.salida),
        urlVuelo,
        urlPerfil,
      });
      for (const correo of destinatarios) {
        this.correo.enviar({ para: correo, asunto, html });
      }
    } catch {
      this.logger.error(
        `No se pudo avisar por correo de la promoción del vuelo ${datos.codigoVuelo}.`,
      );
    }
  }

  /**
   * Correo de la cancelación a cada cliente ACTIVO suscrito (P7). Nunca lanza:
   * la cancelación ya está confirmada.
   */
  async notificarCancelacion(datos: DatosNoticiaCancelacion): Promise<void> {
    try {
      const destinatarios = await this.destinatarios();
      const base = this.config
        .getOrThrow<string>('FRONTEND_URL')
        .replace(/\/+$/, '');
      const { asunto, html } = plantillaNoticiaCancelacion({
        codigoVuelo: datos.codigoVuelo,
        origen: datos.origen,
        destino: datos.destino,
        salida: textoSalida(datos.salida),
        motivo: datos.motivo,
        urlNoticias: `${base}/noticias`,
        urlPerfil: `${base}/perfil`,
      });
      for (const correo of destinatarios) {
        this.correo.enviar({ para: correo, asunto, html });
      }
    } catch {
      this.logger.error(
        `No se pudo avisar por correo de la cancelación del vuelo ${datos.codigoVuelo}.`,
      );
    }
  }

  /** Correos de los clientes ACTIVOS suscritos a las noticias (P7). */
  private async destinatarios(): Promise<string[]> {
    const filas: { correo: string }[] = await this.dataSource.query(
      `SELECT u.correo
       FROM usuario u
       JOIN cliente c ON c.id_cliente = u.id_usuario
       WHERE u.tipo = 'CLIENTE' AND u.estado = 'ACTIVO'
         AND u.eliminado = false AND c.suscrito_noticias = true`,
    );
    return filas.map((f) => f.correo);
  }

  private enlaces(codigoVuelo: number): {
    urlVuelo: string;
    urlPerfil: string;
  } {
    const base = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');
    return {
      urlVuelo: `${base}/vuelos/${codigoVuelo}`,
      urlPerfil: `${base}/perfil`,
    };
  }

  /**
   * Noticias vigentes, de la más reciente a la más antigua (P6, V4). VUELO: el
   * vuelo sigue efectivamente PROGRAMADO (sin el corte de U2). PROMOCION: la
   * promoción sigue activa y el vuelo efectivamente PROGRAMADO. CANCELACION: siempre.
   */
  async listar(pagina: number): Promise<PaginaNoticiasDto> {
    const vigente = `(
      n.tipo = '${TipoNoticia.CANCELACION}'
      OR (n.tipo = '${TipoNoticia.VUELO}' AND ${efectivamenteProgramado('v')})
      OR (n.tipo = '${TipoNoticia.PROMOCION}' AND ${efectivamenteProgramado('v')}
          AND EXISTS (SELECT 1 FROM promocion p WHERE p.id_promocion = n.id_promocion AND p.activa))
    )`;
    const desde = `FROM noticia n JOIN vuelo v ON v.codigo_vuelo = n.codigo_vuelo
       LEFT JOIN promocion pr ON pr.id_promocion = n.id_promocion WHERE ${vigente}`;
    const conteo: { n: string }[] = await this.dataSource.query(
      `SELECT count(*) AS n ${desde}`,
    );
    const filas: {
      id_noticia: string;
      tipo: string;
      titulo: string;
      contenido: string;
      fecha_publicacion: Date;
      codigo_vuelo: number;
      imagen: string | null;
      porcentaje_descuento: number | null;
    }[] = await this.dataSource.query(
      `SELECT n.id_noticia, n.tipo, n.titulo, n.contenido, n.fecha_publicacion,
              n.codigo_vuelo, v.imagen, pr.porcentaje_descuento
       ${desde}
       ORDER BY n.fecha_publicacion DESC, n.id_noticia
       LIMIT ${TAMANO_PAGINA_NOTICIAS} OFFSET $1`,
      [(pagina - 1) * TAMANO_PAGINA_NOTICIAS],
    );
    return {
      elementos: filas.map((f) => ({
        id: f.id_noticia,
        tipo: f.tipo,
        titulo: f.titulo,
        contenido: f.contenido,
        fechaPublicacion: fechaHoraColombia(new Date(f.fecha_publicacion)),
        codigoVuelo: f.codigo_vuelo,
        imagenUrl: this.almacenamiento.urlImagenVuelo(f.imagen),
        porcentaje: f.porcentaje_descuento,
      })),
      total: Number(conteo[0].n),
      pagina,
      tamano: TAMANO_PAGINA_NOTICIAS,
    };
  }
}
