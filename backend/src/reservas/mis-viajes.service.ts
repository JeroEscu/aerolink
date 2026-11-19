import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { sumarDigitos } from '../vuelos/dominio/lote-fuerza-mayor';
import { TAMANO_PAGINA_RESERVAS } from './constantes-reservas';
import { venceHoy } from './dominio/reglas-reserva';
import {
  EtiquetaReserva,
  PaginaReservasDto,
  ReservaDto,
} from './dto/reserva.dto';
import { aVueloReservaDto, consultarVuelosReserva } from './vuelo-reserva';

export const MENSAJE_RESERVA_NO_ENCONTRADA = 'No encontramos esa reserva.';

interface FilaReserva {
  id_reserva: string;
  codigo_reserva: string;
  estado: 'RESERVADA' | 'VENCIDA' | 'CANCELADA';
  codigo_vuelo: number;
  fecha_creacion: Date;
  fecha_vencimiento: Date;
  fecha_cancelacion: Date | null;
  /** RESERVADA con el vencimiento ya pasado, según la hora de la base (V5). */
  vencida: boolean;
}

interface FilaTiquete {
  clase: Clase;
  precio: string;
  porcentaje_descuento: number;
  nombres: string;
  apellidos: string;
  tipo_documento: string;
  documento: string;
}

interface FilaLista {
  id_reserva: string;
  codigo_reserva: string;
  codigo_vuelo: number;
  salida: Date;
  origen: string;
  zona_origen: string;
  destino: string;
  fecha_vencimiento: Date;
  clase: Clase;
  pasajeros: number;
  total: string;
  ahora: Date;
}

/** Etiqueta de una reserva: una RESERVADA con vencimiento pasado es VENCIDA (V5). */
function etiquetaDe(f: FilaReserva): EtiquetaReserva {
  if (f.estado === 'RESERVADA' && f.vencida) {
    return 'VENCIDA';
  }
  return f.estado;
}

/** «Mis viajes» (R5): pestaña Reservas y detalle de las reservas del cliente. */
@Injectable()
export class MisViajesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * RESERVADA vigentes del cliente, de la más reciente a la más antigua, de 10
   * en 10 (clarificación 4). Una sola consulta con `GROUP BY` (sin N+1). Una
   * página que pasa de la última devuelve `elementos` vacío con el `total`.
   */
  async listar(idCliente: string, pagina = 1): Promise<PaginaReservasDto> {
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total FROM reserva r
       WHERE r.id_cliente = $1 AND r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()`,
      [idCliente],
    );
    const filas: FilaLista[] = await this.dataSource.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.codigo_vuelo, r.fecha_vencimiento,
              v.salida, o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              min(t.clase) AS clase, count(t.id_tiquete)::int AS pasajeros,
              trunc(sum(t.precio_pagado))::text AS total, now() AS ahora
       FROM reserva r
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = $1 AND r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()
       GROUP BY r.id_reserva, v.codigo_vuelo, o.id_ciudad, d.id_ciudad
       ORDER BY r.fecha_creacion DESC, r.id_reserva DESC
       LIMIT ${TAMANO_PAGINA_RESERVAS} OFFSET $2`,
      [idCliente, (pagina - 1) * TAMANO_PAGINA_RESERVAS],
    );
    return {
      elementos: filas.map((f) => ({
        id: f.id_reserva,
        codigo: f.codigo_reserva,
        vuelo: {
          codigo: f.codigo_vuelo,
          origen: f.origen,
          destino: f.destino,
          salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
        },
        clase: f.clase,
        pasajeros: f.pasajeros,
        total: f.total,
        fechaVencimiento: new Date(f.fecha_vencimiento).toISOString(),
        venceHoy: venceHoy(new Date(f.fecha_vencimiento), new Date(f.ahora)),
      })),
      total: Number(total),
      pagina,
      tamano: TAMANO_PAGINA_RESERVAS,
    };
  }

  /**
   * Detalle de una reserva del cliente en cualquier etiqueta visible (RESERVADA,
   * VENCIDA, CANCELADA). Una ajena, inexistente, PAGADA o EN_CARRITO responde 404.
   * `manager` permite leerla dentro de la transacción de quien la creó o canceló.
   */
  async detalle(
    idCliente: string,
    idReserva: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ReservaDto> {
    const filas: FilaReserva[] = await manager.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.estado, r.codigo_vuelo, r.fecha_creacion,
              r.fecha_vencimiento, r.fecha_cancelacion,
              (r.fecha_vencimiento <= now()) AS vencida
       FROM reserva r
       WHERE r.id_reserva = $1 AND r.id_cliente = $2
         AND r.estado IN ('RESERVADA', 'VENCIDA', 'CANCELADA')`,
      [idReserva, idCliente],
    );
    if (filas.length === 0) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_RESERVA_NO_ENCONTRADA,
      );
    }
    const reserva = filas[0];
    const tiquetes: FilaTiquete[] = await manager.query(
      `SELECT t.clase, trunc(t.precio_pagado)::text AS precio, t.porcentaje_descuento,
              vj.nombres, vj.apellidos, vj.tipo_documento, vj.documento
       FROM tiquete t JOIN viajero vj ON vj.id_viajero = t.id_viajero
       WHERE t.id_reserva = $1
       ORDER BY vj.nombres, vj.apellidos, vj.id_viajero`,
      [reserva.id_reserva],
    );
    const vuelo = (
      await consultarVuelosReserva(manager, [reserva.codigo_vuelo])
    ).get(reserva.codigo_vuelo);
    if (!vuelo) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_RESERVA_NO_ENCONTRADA,
      );
    }
    const etiqueta = etiquetaDe(reserva);
    return {
      id: reserva.id_reserva,
      codigo: reserva.codigo_reserva,
      etiqueta,
      vuelo: aVueloReservaDto(vuelo),
      clase: tiquetes[0].clase,
      viajeros: tiquetes.map((t) => ({
        nombres: t.nombres,
        apellidos: t.apellidos,
        tipoDocumento: t.tipo_documento,
        documento: t.documento,
      })),
      precioTiquete: tiquetes[0].precio,
      porcentajeDescuento: tiquetes[0].porcentaje_descuento,
      pasajeros: tiquetes.length,
      total: sumarDigitos(tiquetes.map((t) => t.precio)),
      fechaCreacion: new Date(reserva.fecha_creacion).toISOString(),
      fechaVencimiento: new Date(reserva.fecha_vencimiento).toISOString(),
      fechaCancelacion: reserva.fecha_cancelacion
        ? new Date(reserva.fecha_cancelacion).toISOString()
        : null,
      puedeCancelar: etiqueta === 'RESERVADA',
    };
  }
}
