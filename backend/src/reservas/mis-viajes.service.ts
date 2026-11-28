import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { motivoDeContenidoCancelacion } from '../noticias/plantillas-noticia';
import { efectivamenteProgramado } from '../vuelos/dominio/estado-efectivo';
import { etiquetaSilla } from '../check-in/dominio/cabina';
import { ultimos4 } from '../finanzas/dominio/reglas-billetera';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { enPlazo, plazoSolucion } from '../vuelos/dominio/pendiente-solucion';
import { sumarDigitos } from '../vuelos/dominio/solucion-reserva';
import { TAMANO_PAGINA_RESERVAS } from './constantes-reservas';
import {
  compraCancelable,
  etiquetaReserva,
  etiquetaReservaSql,
  historialSql,
  mensajeCompraNoCancelablePorHora,
  venceHoy,
} from './dominio/reglas-reserva';
import { HistorialItemDto, PaginaHistorialDto } from './dto/historial.dto';
import {
  CancelacionAerolineaDto,
  CancelacionClienteDto,
  CancelacionCompraDto,
  MovimientoReservaDto,
  PaginaReservasDto,
  ReembolsoAutomaticoDto,
  ReferenciaCompraDto,
  ReservaDto,
  SolucionPendienteDto,
  SolucionViajeroDto,
  TipoSolucion,
} from './dto/reserva.dto';
import { precioDe } from './operaciones-reserva';
import { tarjetaDeCompra, tarjetasDeTiquetes } from './tarjeta-de-compra';
import {
  aVueloReservaDto,
  consultarVuelosReserva,
  FilaVueloReserva,
} from './vuelo-reserva';

export const MENSAJE_RESERVA_NO_ENCONTRADA = 'No encontramos esa reserva.';

interface FilaReserva {
  id_reserva: string;
  codigo_reserva: string;
  estado: 'RESERVADA' | 'VENCIDA' | 'CANCELADA' | 'PAGADA';
  codigo_vuelo: number;
  fecha_creacion: Date;
  fecha_vencimiento: Date | null;
  fecha_cancelacion: Date | null;
  fecha_pago: Date | null;
  id_reserva_origen: string | null;
  codigo_origen: string | null;
  /** El vuelo sigue efectivamente PROGRAMADO (V4). */
  por_salir: boolean;
  /** RESERVADA con el vencimiento ya pasado, según la hora de la base (V5). */
  vencida: boolean;
  /** Hora de la base, la misma con la que se calcula `por_salir`. */
  ahora: Date;
}

interface FilaTiquete {
  id_tiquete: string;
  id_viajero: string;
  clase: Clase;
  precio: string;
  porcentaje_descuento: number;
  /** Resolución de fuerza mayor del tiquete (V9); nula si no la tiene. */
  res_tipo: TipoSolucion | null;
  res_fecha: Date | null;
  res_monto: string | null;
  res_vuelo_nuevo: number | null;
  /** La resolución la creó el sistema (E7); nulo si no hay resolución. */
  res_automatica: boolean | null;
  /** La fecha de la resolución es la de la noticia de cancelación: se reembolsó al cancelar, sin ventana (§5.3). */
  res_sin_ventana: boolean | null;
  nombres: string;
  apellidos: string;
  tipo_documento: string;
  documento: string;
  /** `silla.numero` del tiquete; nulo si no tiene silla. */
  numero_silla: number | null;
  /** Tiene un `CHECKIN` CONFIRMADO. */
  checkin_hecho: boolean;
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

interface FilaHistorial {
  id_reserva: string;
  codigo_reserva: string;
  codigo_vuelo: number;
  salida: Date;
  origen: string;
  zona_origen: string;
  destino: string;
  clase: Clase;
  pasajeros: number;
  total: string;
  etiqueta: HistorialItemDto['etiqueta'];
}

/** Estado del vuelo con la regla V4: un PROGRAMADO que ya salió es REALIZADO. */
function estadoVueloEfectivo(estado: EstadoVuelo, porSalir: boolean) {
  if (estado === EstadoVuelo.CANCELADO) {
    return EstadoVuelo.CANCELADO;
  }
  return porSalir ? EstadoVuelo.PROGRAMADO : EstadoVuelo.REALIZADO;
}

/** Un movimiento de la cadena, con la reserva a la que pertenece (no sale en el DTO). */
type MovimientoDeCadena = MovimientoReservaDto & { idReserva: string };

/** Etiquetas de una PAGADA con el vuelo cancelado: el detalle muestra el motivo (V9, 020). */
const ETIQUETAS_CON_MOTIVO: string[] = [
  'CANCELADA_AEROLINEA',
  'ELIGE_SOLUCION',
  'REEMBOLSADA_AUTOMATICAMENTE',
];

const iso = (d: Date) => new Date(d).toISOString();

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
   * Entradas del Historial (L4, HU-19): VENCIDA o RESERVADA con el plazo pasado
   * (V5), CANCELADA y PAGADA cuyo vuelo ya no está efectivamente PROGRAMADO
   * (REALIZADA, CANCELADA_AEROLINEA o REEMBOLSADA_AUTOMATICAMENTE; sin las
   * pendientes de solución con plazo vigente, que van en Compras), de la más reciente a la más antigua por
   * fecha de creación, de 10 en 10. Dos consultas sin N+1; una página fuera de
   * rango trae `elementos` vacío con el `total`.
   */
  async listarHistorial(
    idCliente: string,
    pagina = 1,
  ): Promise<PaginaHistorialDto> {
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total
       FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       WHERE r.id_cliente = $1 AND ${historialSql('r', 'v')}`,
      [idCliente],
    );
    const filas: FilaHistorial[] = await this.dataSource.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.codigo_vuelo, v.salida,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              min(t.clase) AS clase, count(t.id_tiquete)::int AS pasajeros,
              trunc(sum(t.precio_pagado))::text AS total,
              ${etiquetaReservaSql('r', 'v')} AS etiqueta
       FROM reserva r
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = $1 AND ${historialSql('r', 'v')}
       GROUP BY r.id_reserva, v.codigo_vuelo, o.id_ciudad, d.id_ciudad
       ORDER BY r.fecha_creacion DESC, r.id_reserva DESC
       LIMIT ${TAMANO_PAGINA_RESERVAS} OFFSET $2`,
      [idCliente, (pagina - 1) * TAMANO_PAGINA_RESERVAS],
    );
    return {
      elementos: filas.map((f) => ({
        id: f.id_reserva,
        codigo: f.codigo_reserva,
        etiqueta: f.etiqueta,
        vuelo: {
          codigo: f.codigo_vuelo,
          origen: f.origen,
          destino: f.destino,
          salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
        },
        clase: f.clase,
        pasajeros: f.pasajeros,
        total: f.total,
      })),
      total: Number(total),
      pagina,
      tamano: TAMANO_PAGINA_RESERVAS,
    };
  }

  /**
   * Detalle de una reserva o compra del cliente en cualquier etiqueta (L4,
   * HU-19). Una ajena, inexistente o EN_CARRITO responde 404. Se lee en
   * consultas fijas, sin N+1 por viajero: la reserva, los tiquetes con su
   * resolución, los vuelos, la noticia, los movimientos, las compras nuevas y
   * las tarjetas de los reintegros. `manager` permite leerla dentro de la
   * transacción de quien la creó, pagó o canceló.
   */
  async detalle(
    idCliente: string,
    idReserva: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ReservaDto> {
    const filas: FilaReserva[] = await manager.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.estado, r.codigo_vuelo, r.fecha_creacion,
              r.fecha_vencimiento, r.fecha_cancelacion, r.fecha_pago,
              r.id_reserva_origen, o.codigo_reserva AS codigo_origen,
              (r.fecha_vencimiento <= now()) AS vencida, now() AS ahora,
              EXISTS (SELECT 1 FROM vuelo v WHERE v.codigo_vuelo = r.codigo_vuelo
                      AND ${efectivamenteProgramado('v')}) AS por_salir
       FROM reserva r
       LEFT JOIN reserva o ON o.id_reserva = r.id_reserva_origen
       WHERE r.id_reserva = $1 AND r.id_cliente = $2
         AND r.estado IN ('RESERVADA', 'VENCIDA', 'CANCELADA', 'PAGADA')`,
      [idReserva, idCliente],
    );
    if (filas.length === 0) {
      throw this.noEncontrada();
    }
    const reserva = filas[0];
    const tiquetes: FilaTiquete[] = await manager.query(
      `SELECT t.id_tiquete, t.id_viajero, t.clase, trunc(t.precio_pagado)::text AS precio,
              t.porcentaje_descuento,
              ra.tipo AS res_tipo, ra.fecha AS res_fecha,
              trunc(ra.monto_reintegrado)::text AS res_monto,
              ra.codigo_vuelo_nuevo AS res_vuelo_nuevo, ra.automatica AS res_automatica,
              (ra.fecha = n.fecha_publicacion) AS res_sin_ventana,
              vj.nombres, vj.apellidos, vj.tipo_documento, vj.documento,
              s.numero AS numero_silla,
              EXISTS (SELECT 1 FROM checkin c
                      WHERE c.id_tiquete = t.id_tiquete AND c.estado = 'CONFIRMADO') AS checkin_hecho
       FROM tiquete t
       JOIN viajero vj ON vj.id_viajero = t.id_viajero
       LEFT JOIN silla s ON s.id_silla = t.id_silla
       LEFT JOIN resolucion_afectacion ra ON ra.id_tiquete = t.id_tiquete
       LEFT JOIN noticia n ON n.codigo_vuelo = $2 AND n.tipo = 'CANCELACION'
       WHERE t.id_reserva = $1
       ORDER BY vj.nombres, vj.apellidos, vj.id_viajero`,
      [reserva.id_reserva, reserva.codigo_vuelo],
    );
    const codigosNuevos = [
      ...new Set(
        tiquetes
          .map((t) => t.res_vuelo_nuevo)
          .filter((c): c is number => typeof c === 'number'),
      ),
    ];
    const vuelos = await consultarVuelosReserva(manager, [
      reserva.codigo_vuelo,
      ...codigosNuevos,
    ]);
    const vuelo = vuelos.get(reserva.codigo_vuelo);
    if (!vuelo || tiquetes.length === 0) {
      throw this.noEncontrada();
    }
    const pendiente = tiquetes.every((t) => !t.res_tipo);
    const plazo = plazoSolucion(new Date(vuelo.salida), vuelo.tipo);
    const etiqueta = etiquetaReserva({
      estado: reserva.estado,
      vencida: Boolean(reserva.vencida),
      estadoVueloEfectivo: estadoVueloEfectivo(vuelo.estado, reserva.por_salir),
      pendiente,
      plazoVencido: !enPlazo(plazo, new Date(reserva.ahora)),
      automatica: tiquetes.some((t) => t.res_automatica),
    });
    const clase = tiquetes[0].clase;
    const esCompra = Boolean(reserva.fecha_pago);
    const movimientos = esCompra
      ? await this.movimientos(manager, reserva.id_reserva)
      : [];
    const soluciones = await this.soluciones(
      manager,
      idCliente,
      reserva,
      tiquetes,
      vuelos,
    );
    const cancelacionAerolinea = await this.cancelacionAerolinea(
      manager,
      reserva,
      vuelo.estado,
      etiqueta,
      esCompra,
    );
    return {
      id: reserva.id_reserva,
      codigo: reserva.codigo_reserva,
      etiqueta,
      vuelo: aVueloReservaDto(vuelo),
      clase,
      viajeros: tiquetes.map((t) => ({
        idTiquete: t.id_tiquete,
        nombres: t.nombres,
        apellidos: t.apellidos,
        tipoDocumento: t.tipo_documento,
        documento: t.documento,
        solucion: soluciones.get(t.id_tiquete) ?? null,
        silla:
          typeof t.numero_silla === 'number'
            ? etiquetaSilla(vuelo.tipo, t.numero_silla)
            : null,
        // Solo en una compra vigente (PAGADA con el vuelo por salir); en las demás, nulo.
        checkin:
          etiqueta === 'PAGADA'
            ? t.checkin_hecho
              ? 'CONFIRMADO'
              : 'PENDIENTE'
            : null,
      })),
      precioTiquete: tiquetes[0].precio,
      porcentajeDescuento: tiquetes[0].porcentaje_descuento,
      pasajeros: tiquetes.length,
      total: sumarDigitos(tiquetes.map((t) => t.precio)),
      fechaCreacion: iso(reserva.fecha_creacion),
      fechaVencimiento: reserva.fecha_vencimiento
        ? iso(reserva.fecha_vencimiento)
        : null,
      fechaCancelacion: reserva.fecha_cancelacion
        ? iso(reserva.fecha_cancelacion)
        : null,
      fechaPago: reserva.fecha_pago ? iso(reserva.fecha_pago) : null,
      costoTiquete:
        clase === Clase.ECONOMICA ? vuelo.costo_economica : vuelo.costo_primera,
      precioActualTiquete:
        etiqueta === 'RESERVADA' ? precioDe(vuelo, clase) : null,
      puedeCancelar: etiqueta === 'RESERVADA',
      puedePagar: etiqueta === 'RESERVADA',
      movimientos: movimientos.map((m) => ({
        tipo: m.tipo,
        monto: m.monto,
        fecha: m.fecha,
        tarjeta: m.tarjeta,
      })),
      esCompra,
      cancelacionCompra:
        etiqueta === 'PAGADA' && reserva.por_salir
          ? await this.vistaPreviaCancelacion(
              manager,
              vuelo,
              tiquetes,
              new Date(reserva.ahora),
            )
          : null,
      cancelacionCliente: this.cancelacionCliente(
        reserva,
        movimientos,
        esCompra,
      ),
      cancelacionAerolinea,
      solucion: this.solucionPendiente(etiqueta, plazo),
      reembolsoAutomatico:
        etiqueta === 'REEMBOLSADA_AUTOMATICAMENTE'
          ? await this.reembolsoAutomatico(manager, tiquetes, pendiente)
          : null,
      origen: reserva.id_reserva_origen
        ? {
            id: reserva.id_reserva_origen,
            codigo: reserva.codigo_origen ?? '',
          }
        : null,
    };
  }

  /** Página de elegir la solución (020): solo con la etiqueta ELIGE_SOLUCION. */
  private solucionPendiente(
    etiqueta: string,
    plazo: Date,
  ): SolucionPendienteDto | null {
    return etiqueta === 'ELIGE_SOLUCION'
      ? { plazo: plazo.toISOString(), puedeElegir: true }
      : null;
  }

  /**
   * Nota del reembolso que hizo el sistema (E7, clarificaciones 1, 2 y 5):
   * `EN_PROCESO` si el plazo venció y la tarea aún no lo procesó (todavía sin
   * resoluciones), `SIN_VENTANA` si se reembolsó al cancelar el vuelo (la fecha
   * de la resolución es la de la noticia) y `VENCIDO` si lo hizo la tarea. El
   * monto y la tarjeta salen de la cadena del PAGO (V10).
   */
  private async reembolsoAutomatico(
    manager: EntityManager,
    tiquetes: FilaTiquete[],
    pendiente: boolean,
  ): Promise<ReembolsoAutomaticoDto | null> {
    const tarjeta = await tarjetaDeCompra(
      manager,
      tiquetes.map((t) => t.id_tiquete),
    );
    if (!tarjeta) {
      return null;
    }
    const automaticos = tiquetes.filter((t) => t.res_automatica);
    const tipo = pendiente
      ? 'EN_PROCESO'
      : automaticos.some((t) => t.res_sin_ventana)
        ? 'SIN_VENTANA'
        : 'VENCIDO';
    const reintegrados = tiquetes.filter((t) => t.res_tipo === 'REINTEGRAR');
    return {
      tipo,
      monto: pendiente
        ? sumarDigitos(tiquetes.map((t) => t.precio))
        : sumarDigitos(reintegrados.map((t) => t.res_monto as string)),
      tarjeta: { tipo: tarjeta.tipo, ultimos4: tarjeta.ultimos4 },
      fecha:
        pendiente || automaticos.length === 0
          ? null
          : iso(automaticos[0].res_fecha as Date),
    };
  }

  private noEncontrada(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    );
  }

  /**
   * Solución de fuerza mayor de cada tiquete (V9, V10), por `id_tiquete`. Las
   * tarjetas de los reintegros salen de una sola llamada a la cadena del PAGO y
   * las compras nuevas de una sola consulta de las reservas derivadas.
   */
  private async soluciones(
    manager: EntityManager,
    idCliente: string,
    reserva: FilaReserva,
    tiquetes: FilaTiquete[],
    vuelos: Map<number, FilaVueloReserva>,
  ): Promise<Map<string, SolucionViajeroDto>> {
    const con = tiquetes.filter((t) => t.res_tipo);
    const resultado = new Map<string, SolucionViajeroDto>();
    if (con.length === 0) {
      return resultado;
    }
    const tarjetas = await tarjetasDeTiquetes(
      manager,
      con.filter((t) => t.res_tipo === 'REINTEGRAR').map((t) => t.id_tiquete),
    );
    const trasladados = con.some((t) => t.res_tipo !== 'REINTEGRAR');
    const derivadas: {
      id_reserva: string;
      codigo_reserva: string;
      codigo_vuelo: number;
      id_viajero: string;
    }[] = trasladados
      ? await manager.query(
          `SELECT d.id_reserva, d.codigo_reserva, d.codigo_vuelo, td.id_viajero
           FROM reserva d JOIN tiquete td ON td.id_reserva = d.id_reserva
           WHERE d.id_reserva_origen = $1 AND d.id_cliente = $2`,
          [reserva.id_reserva, idCliente],
        )
      : [];
    for (const t of con) {
      const tipo = t.res_tipo as TipoSolucion;
      const fecha = iso(t.res_fecha as Date);
      if (tipo === 'REINTEGRAR') {
        resultado.set(t.id_tiquete, {
          tipo,
          fecha,
          monto: t.res_monto,
          tarjeta: tarjetas.get(t.id_tiquete) ?? null,
          vueloNuevo: null,
          compraNueva: null,
        });
        continue;
      }
      const nuevo = t.res_vuelo_nuevo ? vuelos.get(t.res_vuelo_nuevo) : null;
      const derivada = derivadas.find(
        (d) =>
          d.codigo_vuelo === t.res_vuelo_nuevo && d.id_viajero === t.id_viajero,
      );
      const compraNueva: ReferenciaCompraDto | null = derivada
        ? { id: derivada.id_reserva, codigo: derivada.codigo_reserva }
        : null;
      resultado.set(t.id_tiquete, {
        tipo,
        fecha,
        monto: null,
        tarjeta: null,
        vueloNuevo: nuevo
          ? {
              codigo: nuevo.codigo_vuelo,
              origen: nuevo.origen,
              destino: nuevo.destino,
              salida: horaVuelo(
                new Date(nuevo.salida),
                nuevo.zona_origen,
                nuevo.origen,
              ),
            }
          : null,
        compraNueva,
      });
    }
    return resultado;
  }

  /** Compra CANCELADA por el cliente: su propio REINTEGRO (clarificación 4). */
  private cancelacionCliente(
    reserva: FilaReserva,
    movimientos: MovimientoDeCadena[],
    esCompra: boolean,
  ): CancelacionClienteDto | null {
    if (!esCompra || reserva.estado !== 'CANCELADA') {
      return null;
    }
    const propios = movimientos.filter(
      (m) => m.tipo === 'REINTEGRO' && m.idReserva === reserva.id_reserva,
    );
    if (propios.length === 0) {
      return null;
    }
    return {
      fecha: propios[0].fecha,
      monto: sumarDigitos(propios.map((m) => m.monto)),
      tarjeta: propios[0].tarjeta,
    };
  }

  /**
   * La aerolínea canceló el vuelo (V9, V11): una PAGADA con el vuelo cancelado, o
   * una reserva sin pagar que canceló la fuerza mayor. Esto último se reconoce
   * porque `fecha_cancelacion` es igual a la `fecha_publicacion` de la noticia
   * CANCELACION: ambas son el `now()` de la misma transacción (plan §3.2); una
   * cancelación del cliente ocurre en otra. El motivo se lee de esa noticia.
   */
  private async cancelacionAerolinea(
    manager: EntityManager,
    reserva: FilaReserva,
    estadoVuelo: EstadoVuelo,
    etiqueta: string,
    esCompra: boolean,
  ): Promise<CancelacionAerolineaDto | null> {
    const canceladaSinPago = reserva.estado === 'CANCELADA' && !esCompra;
    if (
      estadoVuelo !== EstadoVuelo.CANCELADO ||
      (!ETIQUETAS_CON_MOTIVO.includes(etiqueta) && !canceladaSinPago)
    ) {
      return null;
    }
    const filas: { contenido: string; de_fuerza_mayor: boolean }[] =
      await manager.query(
        `SELECT n.contenido,
                EXISTS (SELECT 1 FROM reserva c
                        WHERE c.id_reserva = $2 AND c.estado = 'CANCELADA'
                          AND c.fecha_pago IS NULL
                          AND c.fecha_cancelacion = n.fecha_publicacion) AS de_fuerza_mayor
         FROM noticia n
         WHERE n.codigo_vuelo = $1 AND n.tipo = 'CANCELACION'`,
        [reserva.codigo_vuelo, reserva.id_reserva],
      );
    const noticia = filas[0];
    if (ETIQUETAS_CON_MOTIVO.includes(etiqueta)) {
      return {
        motivo: noticia
          ? motivoDeContenidoCancelacion(noticia.contenido)
          : null,
      };
    }
    if (!noticia?.de_fuerza_mayor) {
      return null;
    }
    return { motivo: motivoDeContenidoCancelacion(noticia.contenido) };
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
    const conCheckin = tiquetes.some((t) => t.checkin_hecho);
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
        conCheckin,
      };
    }
    const tarjeta = await tarjetaDeCompra(
      manager,
      tiquetes.map((t) => t.id_tiquete),
    );
    return {
      conCheckin,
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

  /** PAGO de la compra o de la cadena de `id_reserva_origen` (una compra derivada muestra el PAGO original, V10) y solo los REINTEGRO propios de esta reserva, por fecha ascendente. */
  private async movimientos(
    manager: EntityManager,
    idReserva: string,
  ): Promise<MovimientoDeCadena[]> {
    const filas: {
      id_reserva: string;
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
       SELECT m.id_reserva, m.tipo, trunc(m.monto)::text AS monto, m.fecha,
              t.tipo AS tarjeta_tipo, t.numero
       FROM movimiento_financiero m
       JOIN cadena c ON c.id_reserva = m.id_reserva
       JOIN tarjeta_simulada t ON t.id_tarjeta = m.id_tarjeta
       WHERE m.tipo = 'PAGO'
          OR (m.tipo = 'REINTEGRO' AND m.id_reserva = $1)
       ORDER BY m.fecha, m.numero`,
      [idReserva],
    );
    return filas.map((f) => ({
      idReserva: f.id_reserva,
      tipo: f.tipo,
      monto: f.monto,
      fecha: new Date(f.fecha).toISOString(),
      tarjeta: { tipo: f.tarjeta_tipo, ultimos4: ultimos4(f.numero) },
    }));
  }
}
