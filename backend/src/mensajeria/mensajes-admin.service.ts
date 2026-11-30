import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CorreoService } from '../correo/correo.service';
import { MENSAJES_POR_PAGINA } from './constantes-mensajeria';
import {
  aMensajeMuro,
  FilaMuro,
  leerMensajeMuro,
  leerMuro,
} from './consultas-mensajeria';
import { plantillaRespuestaMensaje } from './correo-respuesta';
import {
  extractoMensaje,
  MENSAJE_NO_EXISTE,
  mensajeYaRespondido,
  nombreCompleto,
} from './dominio/textos-mensajeria';
import {
  FilaBandejaDto,
  MensajeAbiertoDto,
  PaginaBandejaDto,
  PendientesDto,
} from './dto/bandeja.dto';
import { ListarBandejaDto } from './dto/listar-bandeja.dto';
import { MensajeMuroDto } from './dto/muro.dto';
import { ResponderMensajeDto } from './dto/responder-mensaje.dto';

interface FilaBandeja {
  id_mensaje: string;
  contenido: string;
  fecha_hora: Date;
  estado: 'PENDIENTE' | 'RESPONDIDO';
  usuario: string;
  nombres_cliente: string | null;
  apellidos_cliente: string | null;
  nombres: string | null;
  apellidos: string | null;
  /** La respuesta existe y no tiene texto: se marcó sin responder. */
  sin_respuesta: boolean;
}

interface DuenoMensaje {
  id_cliente: string;
  usuario: string;
  nombres: string | null;
  apellidos: string | null;
}

/** Resultado de atender un mensaje; `correo` va vacío en una marca (no se envía). */
interface Atencion {
  fila: FilaMuro;
  correo: string;
}

const INDICE_UNICO_RESPUESTA = 'uq_mensaje_respuesta';

/** Pendientes: del más antiguo al más reciente por fecha del mensaje. */
export const ORDEN_PENDIENTES = 'ORDER BY m.fecha_hora ASC, m.id_mensaje ASC';

/** Respondidos: lo atendido más recientemente primero (`r` es la respuesta o la marca). */
export const ORDEN_RESPONDIDOS =
  'ORDER BY r.fecha_hora DESC, m.id_mensaje DESC';

/** Bandeja y respuesta del administrador (CU-32, HU-29). Solo mensajes de clientes. */
@Injectable()
export class MensajesAdminService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Bandeja de 10 en 10. Pendientes: del más antiguo al más reciente por fecha del
   * mensaje. Respondidos: del más reciente al más antiguo por fecha de atención.
   */
  async bandeja(dto: ListarBandejaDto): Promise<PaginaBandejaDto> {
    const estado = dto.estado ?? 'PENDIENTE';
    const pagina = dto.pagina ?? 1;
    const orden =
      estado === 'RESPONDIDO' ? ORDEN_RESPONDIDOS : ORDEN_PENDIENTES;
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total FROM mensaje
       WHERE id_mensaje_original IS NULL AND estado = $1`,
      [estado],
    );
    const filas: FilaBandeja[] = await this.dataSource.query(
      `SELECT m.id_mensaje, m.contenido, m.fecha_hora, m.estado, c.usuario,
              c.nombres AS nombres_cliente, c.apellidos AS apellidos_cliente,
              a.nombres, a.apellidos,
              (r.id_mensaje IS NOT NULL AND r.contenido IS NULL) AS sin_respuesta
       FROM mensaje m
       JOIN usuario c ON c.id_usuario = m.id_cliente
       LEFT JOIN mensaje r ON r.id_mensaje_original = m.id_mensaje
       LEFT JOIN usuario a ON a.id_usuario = r.id_administrador
       WHERE m.id_mensaje_original IS NULL AND m.estado = $1
       ${orden}
       LIMIT $2 OFFSET $3`,
      [estado, MENSAJES_POR_PAGINA, (pagina - 1) * MENSAJES_POR_PAGINA],
    );
    return {
      elementos: filas.map((fila): FilaBandejaDto => ({
        id: fila.id_mensaje,
        cliente: {
          nombre: nombreCompleto(fila.nombres_cliente, fila.apellidos_cliente),
          usuario: fila.usuario,
        },
        fechaHora: fila.fecha_hora.toISOString(),
        extracto: extractoMensaje(fila.contenido),
        estado: fila.estado,
        respondidoPor:
          fila.estado === 'RESPONDIDO'
            ? nombreCompleto(fila.nombres, fila.apellidos)
            : null,
        sinRespuesta: fila.sin_respuesta,
      })),
      total: Number(total),
      pagina,
      tamano: MENSAJES_POR_PAGINA,
    };
  }

  /** Mensajes PENDIENTES de todos los clientes, también los bloqueados. */
  async pendientes(): Promise<PendientesDto> {
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total FROM mensaje
       WHERE id_mensaje_original IS NULL AND estado = 'PENDIENTE'`,
    );
    return { cantidad: Number(total) };
  }

  /** Mensaje abierto con el muro del cliente. No marca nada ni reserva el mensaje. */
  async abrir(idMensaje: string): Promise<MensajeAbiertoDto> {
    if (!isUUID(idMensaje)) {
      throw this.noExiste();
    }
    const [dueno]: DuenoMensaje[] = await this.dataSource.query(
      `SELECT m.id_cliente, c.usuario, c.nombres, c.apellidos
       FROM mensaje m JOIN usuario c ON c.id_usuario = m.id_cliente
       WHERE m.id_mensaje = $1 AND m.id_mensaje_original IS NULL`,
      [idMensaje],
    );
    if (!dueno) {
      throw this.noExiste();
    }
    const muro = (await leerMuro(this.dataSource, dueno.id_cliente)).map(
      (fila) => aMensajeMuro(fila),
    );
    const mensaje = muro.find((m) => m.id === idMensaje);
    if (!mensaje) {
      throw this.noExiste();
    }
    return {
      mensaje,
      cliente: {
        nombre: nombreCompleto(dueno.nombres, dueno.apellidos),
        usuario: dueno.usuario,
      },
      muro,
    };
  }

  /**
   * Responde un mensaje PENDIENTE (gana el primero). Un solo `UPDATE`
   * condicionado al estado es el bloqueo; el índice único es la segunda barrera.
   * El correo sale después del COMMIT.
   */
  async responder(
    idAdministrador: string,
    idMensaje: string,
    dto: ResponderMensajeDto,
  ): Promise<MensajeMuroDto> {
    if (!isUUID(idMensaje)) {
      throw this.noExiste();
    }
    const resultado = await this.atender(idMensaje, (m) =>
      this.registrarAtencion(m, idAdministrador, idMensaje, dto.contenido),
    );
    this.avisarAlCliente(resultado.correo);
    return aMensajeMuro(resultado.fila);
  }

  /**
   * «Marcar como respondido» sin escribir respuesta: la misma transacción de
   * responder con una respuesta de `contenido` nulo, y sin correo ni aviso al cliente.
   */
  async marcar(
    idAdministrador: string,
    idMensaje: string,
  ): Promise<MensajeMuroDto> {
    if (!isUUID(idMensaje)) {
      throw this.noExiste();
    }
    const resultado = await this.atender(idMensaje, (m) =>
      this.registrarAtencion(m, idAdministrador, idMensaje, null),
    );
    return aMensajeMuro(resultado.fila);
  }

  /** Corre la transacción y traduce el índice único a «ya respondido». */
  private async atender(
    idMensaje: string,
    operacion: (manager: EntityManager) => Promise<Atencion>,
  ): Promise<Atencion> {
    try {
      return await this.dataSource.transaction(operacion);
    } catch (error) {
      if (this.esIndiceUnicoDeRespuesta(error)) {
        throw await this.yaRespondido(this.dataSource, idMensaje);
      }
      throw error;
    }
  }

  /**
   * Pasa el mensaje a RESPONDIDO y guarda la respuesta (`contenido` nulo = marca).
   * Orden fijo: primero el `UPDATE` condicionado, después el `INSERT`.
   */
  private async registrarAtencion(
    manager: EntityManager,
    idAdministrador: string,
    idMensaje: string,
    contenido: string | null,
  ): Promise<Atencion> {
    // Con TypeORM 1.1, `UPDATE … RETURNING` devuelve [filas, cantidad].
    const [actualizadas]: [{ id_cliente: string }[], number] =
      await manager.query(
        `UPDATE mensaje SET estado = 'RESPONDIDO'
         WHERE id_mensaje = $1 AND id_mensaje_original IS NULL AND estado = 'PENDIENTE'
         RETURNING id_cliente`,
        [idMensaje],
      );
    if (actualizadas.length === 0) {
      throw await this.yaRespondido(manager, idMensaje);
    }
    const idCliente = actualizadas[0].id_cliente;
    await manager.query(
      `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido, estado)
       VALUES ($1, $2, $3, $4, 'RESPONDIDO')`,
      [idCliente, idAdministrador, idMensaje, contenido],
    );
    const fila = await leerMensajeMuro(manager, idMensaje);
    if (contenido === null) {
      return { fila: fila as FilaMuro, correo: '' };
    }
    const [cliente]: { correo: string }[] = await manager.query(
      `SELECT correo FROM usuario WHERE id_usuario = $1`,
      [idCliente],
    );
    return { fila: fila as FilaMuro, correo: cliente.correo };
  }

  /** 404 si no existe o es una respuesta; 409 con el nombre de quien respondió si ya está respondido. */
  private async yaRespondido(
    manager: Pick<EntityManager, 'query'>,
    idMensaje: string,
  ): Promise<ErrorApi> {
    const fila = await leerMensajeMuro(manager, idMensaje);
    if (!fila) {
      return this.noExiste();
    }
    return new ErrorApi(
      409,
      CODIGOS_ERROR.MENSAJE_YA_RESPONDIDO,
      mensajeYaRespondido(nombreCompleto(fila.nombres, fila.apellidos)),
    );
  }

  private noExiste(): ErrorApi {
    return new ErrorApi(404, CODIGOS_ERROR.NO_ENCONTRADO, MENSAJE_NO_EXISTE);
  }

  private esIndiceUnicoDeRespuesta(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }
    const origen = error.driverError as
      { code?: string; constraint?: string } | undefined;
    return (
      origen?.code === '23505' && origen.constraint === INDICE_UNICO_RESPUESTA
    );
  }

  /** Correo en segundo plano: no depende de la suscripción ni del estado del cliente. */
  private avisarAlCliente(correo: string): void {
    const base = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');
    const { asunto, html } = plantillaRespuestaMensaje(`${base}/mensajes`);
    this.correo.enviar({ para: correo, asunto, html });
  }
}
