import { EstadoReserva } from '../../common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { horaVuelo } from '../../vuelos/dominio/hora-vuelo';
import {
  APERTURA_CHECKIN_HORAS,
  CIERRE_CHECKIN_HORAS,
} from '../constantes-check-in';

const MS_HORA = 3_600_000;

/**
 * Estado del check-in de una compra (CK2, CK7). `SIN_PAGAR` y
 * `RESERVA_CANCELADA` no llegan al resumen: la API los responde con 409.
 */
export type EstadoCheckinCompra =
  | 'SIN_PAGAR'
  | 'RESERVA_CANCELADA'
  | 'COMPRA_CANCELADA'
  | 'VUELO_CANCELADO'
  | 'CERRADO'
  | 'NO_HABILITADO'
  | 'DISPONIBLE'
  | 'COMPLETO';

/** Estado de un viajero (tiquete) dentro de una compra. */
export type EstadoCheckinViajero = 'ELEGIBLE' | 'HECHO' | 'NO_ELEGIBLE';

export interface Ventana {
  apertura: Date;
  cierre: Date;
}

/**
 * Ventana del check-in (CK7, RF-49): de la salida menos 24 h a la salida menos
 * el cierre (1 h nacional, 3 h internacional). Los extremos están incluidos.
 */
export function ventanaCheckin(salida: Date, tipo: TipoVuelo): Ventana {
  return {
    apertura: new Date(salida.getTime() - APERTURA_CHECKIN_HORAS * MS_HORA),
    cierre: new Date(salida.getTime() - CIERRE_CHECKIN_HORAS[tipo] * MS_HORA),
  };
}

/** `true` si `ahora` está dentro de la ventana, extremos incluidos. */
export function dentroDeVentana(
  salida: Date,
  tipo: TipoVuelo,
  ahora: Date,
): boolean {
  const { apertura, cierre } = ventanaCheckin(salida, tipo);
  return (
    ahora.getTime() >= apertura.getTime() && ahora.getTime() <= cierre.getTime()
  );
}

export interface DatosCompraCheckin {
  estadoReserva: EstadoReserva;
  /** `reserva.fecha_pago` no nulo: distingue una compra cancelada de una reserva cancelada sin pagar. */
  pagada: boolean;
  estadoVuelo: EstadoVuelo;
  tipoVuelo: TipoVuelo;
  salida: Date;
  /** Todos los tiquetes de la compra ya tienen `CHECKIN` CONFIRMADO. */
  todosHechos?: boolean;
}

/**
 * Estado del check-in de una compra con la regla única de CK2 (la usan las dos
 * modalidades y «Mis viajes»). Precedencia: pago, cancelaciones, ventana. Un
 * vuelo PROGRAMADO cuya salida ya pasó cuenta como cerrado (V4). `COMPLETO`
 * (todos los tiquetes con check-in) solo se informa dentro de la ventana; fuera
 * de ella se ve el estado de la ventana (CK5).
 */
export function estadoCheckinCompra(
  compra: DatosCompraCheckin,
  ahora: Date,
): EstadoCheckinCompra {
  if (compra.estadoReserva === EstadoReserva.CANCELADA) {
    return compra.pagada ? 'COMPRA_CANCELADA' : 'RESERVA_CANCELADA';
  }
  if (compra.estadoReserva !== EstadoReserva.PAGADA) {
    return 'SIN_PAGAR';
  }
  if (compra.estadoVuelo === EstadoVuelo.CANCELADO) {
    return 'VUELO_CANCELADO';
  }
  if (compra.estadoVuelo !== EstadoVuelo.PROGRAMADO) {
    return 'CERRADO';
  }
  const { apertura, cierre } = ventanaCheckin(compra.salida, compra.tipoVuelo);
  if (ahora.getTime() > cierre.getTime()) {
    return 'CERRADO';
  }
  if (ahora.getTime() < apertura.getTime()) {
    return 'NO_HABILITADO';
  }
  return compra.todosHechos ? 'COMPLETO' : 'DISPONIBLE';
}

/**
 * Estado de un viajero: `HECHO` si ya tiene `CHECKIN` CONFIRMADO (CK2, RV9);
 * `ELEGIBLE` si la compra admite check-in; `NO_ELEGIBLE` en los demás casos.
 */
export function estadoCheckinViajero(
  estadoCompra: EstadoCheckinCompra,
  tieneCheckinConfirmado: boolean,
): EstadoCheckinViajero {
  if (tieneCheckinConfirmado) {
    return 'HECHO';
  }
  return estadoCompra === 'DISPONIBLE' || estadoCompra === 'COMPLETO'
    ? 'ELEGIBLE'
    : 'NO_ELEGIBLE';
}

export interface OrigenCheckin {
  /** Zona IANA de la ciudad de origen. */
  zona: string;
  ciudad: string;
}

function mensajeVentana(
  verbo: 'abre' | 'cerró',
  instante: Date,
  origen: OrigenCheckin,
): string {
  const h = horaVuelo(instante, origen.zona, origen.ciudad);
  return `El check-in de este vuelo ${verbo} el ${h.fecha} a las ${h.hora}, hora de ${h.ciudad} (${h.zona}).`;
}

/** Texto de «ya hizo el check-in» para un viajero. */
export function mensajeYaHecho(nombre: string): string {
  return `${nombre} ya hizo el check-in.`;
}

/**
 * Motivo en español de un estado que no admite check-in (CK2, CK7; plan §6.9).
 * La fecha y la hora van en la zona del origen, con la zona visible. Devuelve
 * `null` en `DISPONIBLE` y `COMPLETO`.
 */
export function motivoNoElegible(
  estado: EstadoCheckinCompra,
  datos: { salida: Date; tipoVuelo: TipoVuelo; origen: OrigenCheckin },
): string | null {
  switch (estado) {
    case 'SIN_PAGAR':
      return 'Esta reserva aún no está pagada';
    case 'RESERVA_CANCELADA':
      return 'Esta reserva fue cancelada';
    case 'COMPRA_CANCELADA':
      return 'Esta compra fue cancelada.';
    case 'VUELO_CANCELADO':
      return 'Este vuelo fue cancelado.';
    case 'NO_HABILITADO':
      return mensajeVentana(
        'abre',
        ventanaCheckin(datos.salida, datos.tipoVuelo).apertura,
        datos.origen,
      );
    case 'CERRADO':
      return mensajeVentana(
        'cerró',
        ventanaCheckin(datos.salida, datos.tipoVuelo).cierre,
        datos.origen,
      );
    default:
      return null;
  }
}
