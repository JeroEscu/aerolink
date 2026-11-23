import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { efectivamenteProgramado } from '../vuelos/dominio/estado-efectivo';
import { ultimos4 } from '../finanzas/dominio/reglas-billetera';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { sumarDigitos } from '../vuelos/dominio/lote-fuerza-mayor';
import { TAMANO_PAGINA_RESERVAS } from './constantes-reservas';
import {
  compraCancelable,
  mensajeCompraNoCancelablePorHora,
  venceHoy,
} from './dominio/reglas-reserva';
import {
  CancelacionCompraDto,
  EtiquetaReserva,
  MovimientoReservaDto,
  PaginaReservasDto,
  ReservaDto,
} from './dto/reserva.dto';
import { precioDe } from './operaciones-reserva';
import { tarjetaDeCompra } from './tarjeta-de-compra';
import {
  aVueloReservaDto,
  consultarVuelosReserva,
  FilaVueloReserva,
} from './vuelo-reserva';

export const MENSAJE_RESERVA_NO_ENCONTRADA = 'No encontramos esa reserva.';
export const MENSAJE_DETALLE_NO_DISPONIBLE =
  'El detalle de este viaje todavía no está disponible porque el vuelo ya se realizó o fue cancelado. Pronto podrás verlo en el historial de Mis viajes.';

interface FilaReserva {
  id_reserva: string;
  codigo_reserva: string;
  estado: 'RESERVADA' | 'VENCIDA' | 'CANCELADA' | 'PAGADA';
  codigo_vuelo: number;
  fecha_creacion: Date;
  fecha_vencimiento: Date | null;
  fecha_cancelacion: Date | null;
  fecha_pago: Date | null;
  /** El vuelo sigue efectivamente PROGRAMADO (V4). */
  por_salir: boolean;
  /** RESERVADA con el vencimiento ya pasado, según la hora de la base (V5). */
  vencida: boolean;
  /** Hora de la base, la misma con la que se calcula `por_salir`. */
  ahora: Date;
}

interface FilaTiquete {
  id_tiquete: string;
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
              r.fecha_vencimiento, r.fecha_cancelacion, r.fecha_pago,
              (r.fecha_vencimiento <= now()) AS vencida, now() AS ahora,
              EXISTS (SELECT 1 FROM vuelo v WHERE v.codigo_vuelo = r.codigo_vuelo
                      AND ${efectivamenteProgramado('v')}) AS por_salir
       FROM reserva r
       WHERE r.id_reserva = $1 AND r.id_cliente = $2
         AND r.estado IN ('RESERVADA', 'VENCIDA', 'CANCELADA', 'PAGADA')`,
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
    // Hasta la 019 (historial), una compra solo se ve mientras su vuelo está por salir.
    if (reserva.estado === 'PAGADA' && !reserva.por_salir) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_DETALLE_NO_DISPONIBLE,
      );
    }
    const tiquetes: FilaTiquete[] = await manager.query(
      `SELECT t.id_tiquete, t.clase, trunc(t.precio_pagado)::text AS precio, t.porcentaje_descuento,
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
    const clase = tiquetes[0].clase;
    const movimientos =
      etiqueta === 'PAGADA'
        ? await this.movimientos(manager, reserva.id_reserva)
        : [];
    return {
      id: reserva.id_reserva,
      codigo: reserva.codigo_reserva,
      etiqueta,
      vuelo: aVueloReservaDto(vuelo),
      clase,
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
      fechaVencimiento: reserva.fecha_vencimiento
        ? new Date(reserva.fecha_vencimiento).toISOString()
        : null,
      fechaCancelacion: reserva.fecha_cancelacion
        ? new Date(reserva.fecha_cancelacion).toISOString()
        : null,
      fechaPago: reserva.fecha_pago
        ? new Date(reserva.fecha_pago).toISOString()
        : null,
      costoTiquete:
        clase === Clase.ECONOMICA ? vuelo.costo_economica : vuelo.costo_primera,
      precioActualTiquete:
        etiqueta === 'RESERVADA' ? precioDe(vuelo, clase) : null,
      puedeCancelar: etiqueta === 'RESERVADA',
      puedePagar: etiqueta === 'RESERVADA',
      movimientos,
      esCompra: Boolean(reserva.fecha_pago),
      cancelacionCompra:
        etiqueta === 'PAGADA' && reserva.por_salir
          ? await this.vistaPreviaCancelacion(
              manager,
              vuelo,
              tiquetes,
              new Date(reserva.ahora),
            )
          : null,
    };
  }

  /**
   * HU-18: si la compra se puede cancelar (más de 1 h para la salida), lo que se
   * reintegraría y a qué tarjeta (la del PAGO de la cadena, V10); si no, el
   * motivo de `HU18-V3`.
   */
  private async vistaPreviaCancelacion(
    manager: EntityManager,
    vuelo: FilaVueloReserva,
    tiquetes: FilaTiquete[],
    ahora: Date,
  ): Promise<CancelacionCompraDto> {
    const salida = new Date(vuelo.salida);
    if (!compraCancelable(salida, ahora)) {
      return {
        cancelable: false,
        motivoNoCancelable: mensajeCompraNoCancelablePorHora(
          salida,
          vuelo.zona_origen,
          vuelo.origen,
          ahora,
        ),
        reintegroPrevisto: null,
      };
    }
    const tarjeta = await tarjetaDeCompra(
      manager,
      tiquetes.map((t) => t.id_tiquete),
    );
    return {
      cancelable: true,
      motivoNoCancelable: null,
      reintegroPrevisto: tarjeta
        ? {
            monto: sumarDigitos(tiquetes.map((t) => t.precio)),
            tarjeta: { tipo: tarjeta.tipo, ultimos4: tarjeta.ultimos4 },
          }
        : null,
    };
  }

  /** PAGO y REINTEGRO de la compra y de sus antecesoras por `id_reserva_origen` (una compra reprogramada muestra el PAGO original, V10), por fecha ascendente. */
  private async movimientos(
    manager: EntityManager,
    idReserva: string,
  ): Promise<MovimientoReservaDto[]> {
    const filas: {
      tipo: 'PAGO' | 'REINTEGRO';
      monto: string;
      fecha: Date;
      tarjeta_tipo: 'CREDITO' | 'DEBITO';
      numero: string;
    }[] = await manager.query(
      `WITH RECURSIVE cadena AS (
         SELECT id_reserva, id_reserva_origen FROM reserva WHERE id_reserva = $1
         UNION
         SELECT r.id_reserva, r.id_reserva_origen
         FROM reserva r JOIN cadena c ON r.id_reserva = c.id_reserva_origen
       )
       SELECT m.tipo, trunc(m.monto)::text AS monto, m.fecha,
              t.tipo AS tarjeta_tipo, t.numero
       FROM movimiento_financiero m
       JOIN cadena c ON c.id_reserva = m.id_reserva
       JOIN tarjeta_simulada t ON t.id_tarjeta = m.id_tarjeta
       WHERE m.tipo IN ('PAGO', 'REINTEGRO')
       ORDER BY m.fecha, m.numero`,
      [idReserva],
    );
    return filas.map((f) => ({
      tipo: f.tipo,
      monto: f.monto,
      fecha: new Date(f.fecha).toISOString(),
      tarjeta: { tipo: f.tarjeta_tipo, ultimos4: ultimos4(f.numero) },
    }));
  }
}
