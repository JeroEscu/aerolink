import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJES_PENDIENTES_MAX } from './constantes-mensajeria';
import { aMensajeMuro, FilaMuro, leerMuro } from './consultas-mensajeria';
import { MENSAJE_LIMITE_PENDIENTES } from './dominio/textos-mensajeria';
import { EnviarMensajeDto } from './dto/enviar-mensaje.dto';
import { MensajeMuroDto, MuroDto, NoVistasDto } from './dto/muro.dto';

/** Muro del cliente (CU-31, HU-28): abrir, enviar y contar respuestas sin ver. */
@Injectable()
export class MensajesClienteService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Abre el panel o «Actualizar» (MS6). En una sola transacción marca como vistas
   * las respuestas sin ver del propio cliente y las devuelve con `nueva: true`.
   */
  async abrir(idCliente: string): Promise<MuroDto> {
    return this.dataSource.transaction(async (manager) => {
      // Con TypeORM 1.1, `UPDATE … RETURNING` devuelve [filas, cantidad].
      const [vistas]: [{ id_mensaje: string }[], number] = await manager.query(
        `UPDATE mensaje SET fecha_vista = now()
         WHERE id_cliente = $1 AND id_mensaje_original IS NOT NULL AND fecha_vista IS NULL
           AND contenido IS NOT NULL
         RETURNING id_mensaje`,
        [idCliente],
      );
      const nuevas = new Set(vistas.map((fila) => fila.id_mensaje));
      const filas = await leerMuro(manager, idCliente);
      return {
        mensajes: filas.map((fila) => aMensajeMuro(fila, nuevas)),
        pendientes: filas.filter((fila) => fila.estado === 'PENDIENTE').length,
      };
    });
  }

  /**
   * Envía un mensaje (MS4). La fila `cliente` se bloquea primero: dos envíos del
   * mismo cliente hacen fila y el segundo ve el conteo ya actualizado.
   */
  async enviar(
    idCliente: string,
    dto: EnviarMensajeDto,
  ): Promise<MensajeMuroDto> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
        [idCliente],
      );
      const [{ total }]: { total: string }[] = await manager.query(
        `SELECT count(*)::text AS total FROM mensaje
         WHERE id_cliente = $1 AND estado = 'PENDIENTE'`,
        [idCliente],
      );
      if (Number(total) >= MENSAJES_PENDIENTES_MAX) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.LIMITE_MENSAJES_PENDIENTES,
          MENSAJE_LIMITE_PENDIENTES,
        );
      }
      const [fila]: FilaMuro[] = await manager.query(
        `INSERT INTO mensaje (id_cliente, contenido, estado)
         VALUES ($1, $2, 'PENDIENTE')
         RETURNING id_mensaje, contenido, fecha_hora, estado,
                   NULL::uuid AS id_respuesta, NULL::text AS contenido_respuesta,
                   NULL::timestamptz AS fecha_respuesta,
                   NULL::text AS nombres, NULL::text AS apellidos`,
        [idCliente, dto.contenido],
      );
      return aMensajeMuro(fila);
    });
  }

  /** Respuestas con texto que el cliente todavía no vio (burbuja, MS6); la marca no cuenta (MS7). */
  async noVistas(idCliente: string): Promise<NoVistasDto> {
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total FROM mensaje
       WHERE id_cliente = $1 AND id_mensaje_original IS NOT NULL AND fecha_vista IS NULL
         AND contenido IS NOT NULL`,
      [idCliente],
    );
    return { cantidad: Number(total) };
  }
}
