import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { fechaHoraColombia } from '../vuelos/dominio/hora-vuelo';
import { ReservaDto } from './dto/reserva.dto';
import {
  MENSAJE_RESERVA_NO_ENCONTRADA,
  MisViajesService,
} from './mis-viajes.service';

export const mensajeReservaVencida = (codigo: string, vencimiento: Date) => {
  const [fecha, hora] = fechaHoraColombia(vencimiento).split(' ');
  return `La reserva ${codigo} ya venció. Superó su plazo de pago (${fecha} a las ${hora}). Ya no se puede cancelar.`;
};

export const mensajeReservaYaCancelada = (codigo: string) =>
  `La reserva ${codigo} ya está cancelada.`;

interface FilaReservaCancelar {
  codigo_reserva: string;
  estado: string;
  fecha_vencimiento: Date | null;
  /** RESERVADA con el plazo vencido, según la hora de la base (V5). */
  vencida: boolean;
}

type Resultado =
  | { tipo: 'CANCELADA'; reserva: ReservaDto }
  | { tipo: 'VENCIDA'; codigo: string; vencimiento: Date }
  | { tipo: 'YA_CANCELADA'; codigo: string };

/**
 * Cancelar una reserva (HU-16, CU-18, J11): la reserva completa, sin cobro ni
 * correo. Una sola transacción (BD-6) que bloquea primero el vuelo, como la
 * fuerza mayor (X16), y después la reserva; así no se cruza con V11.
 */
@Injectable()
export class CancelacionReservaService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly misViajes: MisViajesService,
  ) {}

  /**
   * @throws ErrorApi 404 `NO_ENCONTRADO` si es ajena, inexistente, PAGADA o EN_CARRITO.
   * @throws ErrorApi 409 `RESERVA_VENCIDA` si superó su plazo (queda VENCIDA).
   * @throws ErrorApi 409 `RESERVA_NO_CANCELABLE` si ya está cancelada.
   */
  async cancelar(idCliente: string, idReserva: string): Promise<ReservaDto> {
    // Se devuelve un resultado y el error de negocio se lanza fuera de la
    // transacción: así «vencida» se guarda aunque la operación responda 409.
    const resultado = await this.dataSource.transaction(
      async (manager): Promise<Resultado> => {
        // Su vuelo y su dueño no cambian: se lee sin bloquear para saber qué vuelo bloquear.
        const previas: { codigo_vuelo: number }[] = await manager.query(
          `SELECT codigo_vuelo FROM reserva
           WHERE id_reserva = $1 AND id_cliente = $2
             AND estado IN ('RESERVADA', 'VENCIDA', 'CANCELADA')`,
          [idReserva, idCliente],
        );
        if (previas.length === 0) {
          throw this.noEncontrada();
        }
        await this.disponibilidad.bloquearVuelo(
          manager,
          previas[0].codigo_vuelo,
        );
        const filas: FilaReservaCancelar[] = await manager.query(
          `SELECT codigo_reserva, estado, fecha_vencimiento,
                  (fecha_vencimiento <= now()) AS vencida
           FROM reserva
           WHERE id_reserva = $1 AND id_cliente = $2 FOR UPDATE`,
          [idReserva, idCliente],
        );
        const reserva = filas[0];
        if (
          !reserva ||
          !['RESERVADA', 'VENCIDA', 'CANCELADA'].includes(reserva.estado)
        ) {
          throw this.noEncontrada();
        }
        if (reserva.estado === 'CANCELADA') {
          return { tipo: 'YA_CANCELADA', codigo: reserva.codigo_reserva };
        }
        const vencimiento = new Date(reserva.fecha_vencimiento as Date);
        if (reserva.estado === 'VENCIDA') {
          return {
            tipo: 'VENCIDA',
            codigo: reserva.codigo_reserva,
            vencimiento,
          };
        }
        if (reserva.vencida) {
          // Evaluación perezosa (J8): se guarda VENCIDA aunque la tarea no haya corrido.
          await manager.query(
            `UPDATE reserva SET estado = 'VENCIDA' WHERE id_reserva = $1`,
            [idReserva],
          );
          return {
            tipo: 'VENCIDA',
            codigo: reserva.codigo_reserva,
            vencimiento,
          };
        }
        await manager.query(
          `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now()
           WHERE id_reserva = $1`,
          [idReserva],
        );
        return {
          tipo: 'CANCELADA',
          reserva: await this.misViajes.detalle(idCliente, idReserva, manager),
        };
      },
    );

    if (resultado.tipo === 'VENCIDA') {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.RESERVA_VENCIDA,
        mensajeReservaVencida(resultado.codigo, resultado.vencimiento),
      );
    }
    if (resultado.tipo === 'YA_CANCELADA') {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.RESERVA_NO_CANCELABLE,
        mensajeReservaYaCancelada(resultado.codigo),
      );
    }
    return resultado.reserva;
  }

  private noEncontrada(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    );
  }
}
