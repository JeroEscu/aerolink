import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { TipoNoticia } from '../common/enums/tipo-noticia.enum';
import { CorreoService } from '../correo/correo.service';
import { plantillaNoticia } from '../correo/plantillas/noticia';
import { efectivamenteProgramado } from '../vuelos/dominio/estado-efectivo';
import { fechaHoraColombia, HoraVuelo } from '../vuelos/dominio/hora-vuelo';
import { PaginaNoticiasDto } from './dto/pagina-noticias.dto';
import {
  contenidoNoticiaVuelo,
  formatearPesos,
  textoSalida,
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
    const desde = `FROM noticia n JOIN vuelo v ON v.codigo_vuelo = n.codigo_vuelo WHERE ${vigente}`;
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
    }[] = await this.dataSource.query(
      `SELECT n.id_noticia, n.tipo, n.titulo, n.contenido, n.fecha_publicacion,
              n.codigo_vuelo, v.imagen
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
      })),
      total: Number(conteo[0].n),
      pagina,
      tamano: TAMANO_PAGINA_NOTICIAS,
    };
  }
}
