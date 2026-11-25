import { Clase } from '../../common/enums/clase.enum';
import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';
import { normalizarDocumento } from '../../common/validaciones/documento';
import {
  MAX_TIQUETES_POR_CLIENTE_Y_VUELO,
  VISIBILIDAD_HORAS,
} from '../../vuelos/constantes-vuelos';
import { edadEnColombia } from '../../vuelos/dominio/edad';
import {
  efectivamenteProgramado,
  esVisible,
} from '../../vuelos/dominio/estado-efectivo';
import { hoyEnZona, horaVuelo } from '../../vuelos/dominio/hora-vuelo';
import {
  pendienteVencidaSql,
  pendienteVigenteSql,
  reembolsoAutomaticoSql,
} from '../../vuelos/dominio/pendiente-solucion';
import {
  HORAS_CANCELACION_COMPRA,
  HORAS_VIGENCIA_RESERVA,
} from '../constantes-reservas';

/** Reglas puras de las reservas (J3 a J7, X13, clarificaciones 6 y 7). Sin base de datos ni reloj propio. */

const MS_POR_HORA = 3_600_000;
const EDAD_ADULTO = 18;

/**
 * Vencimiento de una reserva creada en `ahora` (J6, J7): lo que ocurra primero
 * entre `ahora` + 24 h y el cierre de ventas del vuelo (salida menos 1 h en
 * nacional o 3 h en internacional).
 */
export function vencimientoReserva(
  ahora: Date,
  salida: Date,
  tipo: TipoVuelo,
): Date {
  const porPlazo = ahora.getTime() + HORAS_VIGENCIA_RESERVA * MS_POR_HORA;
  const porCierre = salida.getTime() - VISIBILIDAD_HORAS[tipo] * MS_POR_HORA;
  return new Date(Math.min(porPlazo, porCierre));
}

/**
 * El vuelo se puede reservar (J7 = U2): efectivamente PROGRAMADO y con la salida
 * a más de 1 h (nacional) o 3 h (internacional).
 */
export function abiertoAVenta(
  vuelo: { estado: EstadoVuelo; tipo: TipoVuelo; salida: Date },
  ahora: Date,
): boolean {
  return esVisible(vuelo, ahora);
}

/** Tiquetes que el cliente aún puede reservar en un vuelo (J3); nunca negativo. */
export function tiquetesDisponiblesParaReservar(yaReservados: number): number {
  return Math.max(0, MAX_TIQUETES_POR_CLIENTE_Y_VUELO - yaReservados);
}

interface ConDocumento {
  tipoDocumento: string;
  documento: string;
}

/** Clave de un documento: tipo y número normalizado (mayúsculas, sin espacios ni guiones). */
export function claveDocumento(v: ConDocumento): string {
  return `${v.tipoDocumento}|${normalizarDocumento(v.documento)}`;
}

/**
 * Índices de los viajeros cuyo documento (tipo y número normalizado) ya aparece
 * en un viajero anterior (X13). El primero de cada documento no se marca.
 */
export function documentosRepetidos(viajeros: ConDocumento[]): number[] {
  const vistos = new Set<string>();
  const repetidos: number[] = [];
  viajeros.forEach((v, i) => {
    const clave = claveDocumento(v);
    if (vistos.has(clave)) {
      repetidos.push(i);
    }
    vistos.add(clave);
  });
  return repetidos;
}

/** Algún viajero tiene 18 años o más según la fecha de Colombia (J5). Quien cumple 18 hoy cuenta. */
export function hayAdulto(
  viajeros: { fechaNacimiento: string }[],
  ahora: Date,
): boolean {
  return viajeros.some(
    (v) => edadEnColombia(v.fechaNacimiento, ahora) >= EDAD_ADULTO,
  );
}

/**
 * Clase que viene elegida al abrir el resumen (X5, clarificación 6): la del
 * filtro o la económica; si no alcanza para todos los pasajeros, la otra. Si
 * ninguna alcanza (U11 lo evita), queda la preferida. El frontend tiene una
 * copia con la misma tabla de casos.
 */
export function claseInicial(
  filtro: Clase | undefined,
  cupos: Record<Clase, number>,
  pasajeros: number,
): Clase {
  const preferida = filtro ?? Clase.ECONOMICA;
  const otra = preferida === Clase.ECONOMICA ? Clase.PRIMERA : Clase.ECONOMICA;
  if (cupos[preferida] >= pasajeros) {
    return preferida;
  }
  return cupos[otra] >= pasajeros ? otra : preferida;
}

/** La fecha de Colombia del vencimiento es la de hoy (clarificación 7). */
export function venceHoy(fechaVencimiento: Date, ahora: Date): boolean {
  return hoyEnColombia(fechaVencimiento) === hoyEnColombia(ahora);
}

/** Precio por tiquete (dígitos enteros) por cantidad, exacto con BigInt (DAT-3). */
export function subtotal(precioTiquete: string, cantidad: number): string {
  return (BigInt(precioTiquete) * BigInt(cantidad)).toString();
}

/** Tiquetes que el cliente aún puede comprar en un vuelo (J3, N8): 5 menos los ya pagados; nunca negativo. */
export function tiquetesDisponiblesParaComprar(yaPagados: number): number {
  return Math.max(0, MAX_TIQUETES_POR_CLIENTE_Y_VUELO - yaPagados);
}

export type MotivoRetiro = 'CANCELADO' | 'REALIZADO' | 'VENTA_CERRADA';

/**
 * Por qué un vuelo ya no se puede tener en el carrito (V11, J7), o `null` si
 * sigue a la venta: cancelado, realizado (o con la salida ya pasada) o con la
 * venta cerrada (menos de 1 h nacional o 3 h internacional para salir).
 */
export function motivoRetiro(
  vuelo: { estado: EstadoVuelo; tipo: TipoVuelo; salida: Date },
  ahora: Date,
): MotivoRetiro | null {
  if (vuelo.estado === EstadoVuelo.CANCELADO) {
    return 'CANCELADO';
  }
  if (
    vuelo.estado === EstadoVuelo.REALIZADO ||
    vuelo.salida.getTime() <= ahora.getTime()
  ) {
    return 'REALIZADO';
  }
  return abiertoAVenta(vuelo, ahora) ? null : 'VENTA_CERRADA';
}

/**
 * La compra aún se puede cancelar (L2): faltan más de `HORAS_CANCELACION_COMPRA`
 * horas para la salida, en nacionales e internacionales. A exactamente 1 h ya no.
 * El estado del vuelo se comprueba aparte (efectivamente PROGRAMADO).
 */
export function compraCancelable(salida: Date, ahora: Date): boolean {
  return (
    salida.getTime() - ahora.getTime() > HORAS_CANCELACION_COMPRA * MS_POR_HORA
  );
}

/**
 * Misma regla que `compraCancelable`, en SQL con la hora de la base. El alias
 * lo escribe el programador, nunca el usuario (SEG-2).
 */
export function compraCancelableSql(alias: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(alias)) {
    throw new Error(`Alias SQL no válido: ${alias}`);
  }
  return `(${alias}.salida > now() + ${HORAS_CANCELACION_COMPRA} * interval '1 hour')`;
}

/**
 * Motivo (sin el prefijo) por el que una compra no se puede cancelar por la
 * hora (HU18-V3): el
 * vuelo sale en el origen «hoy a las HH:MM» o «el DD/MM/AAAA a las HH:MM».
 */
export function mensajeCompraNoCancelablePorHora(
  salida: Date,
  zonaOrigen: string,
  ciudadOrigen: string,
  ahora: Date,
): string {
  const h = horaVuelo(salida, zonaOrigen, ciudadOrigen);
  const esHoy = hoyEnZona(zonaOrigen, salida) === hoyEnZona(zonaOrigen, ahora);
  const cuando = esHoy
    ? `hoy a las ${h.hora}`
    : `el ${h.fecha} a las ${h.hora}`;
  return `Solo se puede cancelar hasta 1 hora antes de la salida. El vuelo sale ${cuando}, en menos de 1 hora.`;
}

/** Título del aviso; el 409 lo antepone al motivo, el DTO solo lleva el motivo. */
export const PREFIJO_COMPRA_NO_CANCELABLE = 'No puedes cancelar esta compra.';

/** Motivo cuando el vuelo se canceló o ya salió (CU-21). */
export const MENSAJE_COMPRA_VUELO_NO_PROGRAMADO =
  'No puedes cancelar esta compra: el vuelo ya salió o fue cancelado.';

/** Motivo cuando la compra ya estaba cancelada. */
export const mensajeCompraYaCancelada = (codigo: string): string =>
  `La compra ${codigo} ya está cancelada.`;

/**
 * Etiqueta derivada de una reserva (L4, diccionario `Reserva.etiqueta`), sin
 * columnas nuevas. Una RESERVADA con el plazo pasado es VENCIDA (V5). Una PAGADA
 * con el vuelo cancelado es ELIGE_SOLUCION (pendiente con plazo vigente, E6),
 * REEMBOLSADA_AUTOMATICAMENTE (pendiente con plazo vencido que la tarea aún no
 * procesó, o con resoluciones creadas por el sistema, E7) o CANCELADA_AEROLINEA
 * (resuelta por el comprador, L4). Con el vuelo realizado (o ya salido, V4) es
 * REALIZADA. Los demás estados se devuelven tal cual.
 */
export type EtiquetaReserva =
  | 'RESERVADA'
  | 'VENCIDA'
  | 'CANCELADA'
  | 'PAGADA'
  | 'REALIZADA'
  | 'CANCELADA_AEROLINEA'
  | 'ELIGE_SOLUCION'
  | 'REEMBOLSADA_AUTOMATICAMENTE';

export function etiquetaReserva(datos: {
  estado: 'RESERVADA' | 'VENCIDA' | 'CANCELADA' | 'PAGADA';
  /** RESERVADA con el vencimiento ya pasado. */
  vencida: boolean;
  /** Estado del vuelo ya con la regla V4 aplicada (`estadoEfectivo`). */
  estadoVueloEfectivo: EstadoVuelo;
  /** Ningún tiquete tiene resolución (solo importa con PAGADA y vuelo CANCELADO). */
  pendiente: boolean;
  /** `ahora >= plazo` de la solución (solo importa si `pendiente`). */
  plazoVencido: boolean;
  /** Algún tiquete tiene una resolución creada por el sistema (E7). */
  automatica: boolean;
}): EtiquetaReserva {
  if (datos.estado === 'RESERVADA' && datos.vencida) {
    return 'VENCIDA';
  }
  if (datos.estado === 'PAGADA') {
    if (datos.estadoVueloEfectivo === EstadoVuelo.CANCELADO) {
      if (datos.pendiente) {
        return datos.plazoVencido
          ? 'REEMBOLSADA_AUTOMATICAMENTE'
          : 'ELIGE_SOLUCION';
      }
      return datos.automatica
        ? 'REEMBOLSADA_AUTOMATICAMENTE'
        : 'CANCELADA_AEROLINEA';
    }
    if (datos.estadoVueloEfectivo === EstadoVuelo.REALIZADO) {
      return 'REALIZADA';
    }
  }
  return datos.estado;
}

const ALIAS_VALIDO = /^[a-z_][a-z0-9_]*$/;

function validarAlias(...alias: string[]): void {
  for (const a of alias) {
    if (!ALIAS_VALIDO.test(a)) {
      throw new Error(`Alias SQL no válido: ${a}`);
    }
  }
}

/**
 * Misma regla que `etiquetaReserva`, como `CASE` de SQL con la hora de la base.
 * Los alias los escribe el programador, nunca el usuario (SEG-2).
 */
export function etiquetaReservaSql(aliasR: string, aliasV: string): string {
  validarAlias(aliasR, aliasV);
  return `(CASE
    WHEN ${aliasR}.estado = 'RESERVADA' AND ${aliasR}.fecha_vencimiento <= now() THEN 'VENCIDA'
    WHEN ${pendienteVigenteSql(aliasR, aliasV)} THEN 'ELIGE_SOLUCION'
    WHEN ${pendienteVencidaSql(aliasR, aliasV)} THEN 'REEMBOLSADA_AUTOMATICAMENTE'
    WHEN ${aliasR}.estado = 'PAGADA' AND ${aliasV}.estado = '${EstadoVuelo.CANCELADO}' AND ${reembolsoAutomaticoSql(aliasR)} THEN 'REEMBOLSADA_AUTOMATICAMENTE'
    WHEN ${aliasR}.estado = 'PAGADA' AND ${aliasV}.estado = '${EstadoVuelo.CANCELADO}' THEN 'CANCELADA_AEROLINEA'
    WHEN ${aliasR}.estado = 'PAGADA' AND NOT ${efectivamenteProgramado(aliasV)} THEN 'REALIZADA'
    ELSE ${aliasR}.estado
  END)`;
}

/**
 * Filtro SQL de la pestaña Historial (L4): VENCIDA, CANCELADA, RESERVADA con el
 * plazo pasado (V5) y PAGADA cuyo vuelo ya no está efectivamente PROGRAMADO,
 * salvo las pendientes de solución con plazo vigente, que van en Compras (020).
 */
export function historialSql(aliasR: string, aliasV: string): string {
  validarAlias(aliasR, aliasV);
  return `(${aliasR}.estado IN ('VENCIDA', 'CANCELADA')
    OR (${aliasR}.estado = 'RESERVADA' AND ${aliasR}.fecha_vencimiento <= now())
    OR (${aliasR}.estado = 'PAGADA' AND NOT ${efectivamenteProgramado(aliasV)}
        AND NOT ${pendienteVigenteSql(aliasR, aliasV)}))`;
}
