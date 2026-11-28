import { Clase } from '../../common/enums/clase.enum';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';
import type { EtiquetaReserva } from '../dominio/reglas-reserva';
import { VueloReservaDto } from './cotizacion.dto';

/**
 * Etiqueta derivada de una reserva (L4, V4, V5): una RESERVADA con vencimiento
 * pasado es VENCIDA; una PAGADA de un vuelo realizado es REALIZADA y de uno
 * cancelado, CANCELADA_AEROLINEA.
 */
export type { EtiquetaReserva };

export type TipoSolucion = 'REINTEGRAR' | 'REUBICAR' | 'REPROGRAMAR';

/** Compra nueva creada por una reubicación o reprogramación (V10). */
export class ReferenciaCompraDto {
  id: string;
  codigo: string;
}

/** Solución de fuerza mayor para un viajero (V9, V10, clarificación 1). */
export class SolucionViajeroDto {
  tipo: TipoSolucion;
  /** ISO 8601: cuándo se resolvió. */
  fecha: string;
  /** Dígitos enteros (DAT-3); solo REINTEGRAR. */
  monto: string | null;
  /** Tarjeta que recibió el reintegro; solo REINTEGRAR. */
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string } | null;
  /** Solo REUBICAR y REPROGRAMAR. */
  vueloNuevo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: HoraVueloDto;
  } | null;
  /** Compra nueva que cubre a este viajero; solo REUBICAR y REPROGRAMAR. */
  compraNueva: ReferenciaCompraDto | null;
}

export class ViajeroReservaDto {
  /** Id del tiquete: con él se descarga el pasabordo (HU-23). */
  idTiquete: string;
  nombres: string;
  apellidos: string;
  tipoDocumento: string;
  documento: string;
  /** Solución de fuerza mayor de su tiquete; nulo si no la tiene. */
  solucion: SolucionViajeroDto | null;
  /** Fila y letra de su silla («14C»); nulo si aún no tiene (HU-23). */
  silla: string | null;
  /** Check-in del viajero en una compra vigente; nulo si la compra no está vigente (HU23-V14). */
  checkin: 'CONFIRMADO' | 'PENDIENTE' | null;
}

export class MovimientoReservaDto {
  tipo: 'PAGO' | 'REINTEGRO';
  /** Dígitos enteros (DAT-3). */
  monto: string;
  /** ISO 8601. */
  fecha: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

/** Reintegro de una compra cancelada o por cancelar (L3). */
export class ReintegroDto {
  /** Dígitos enteros (DAT-3). */
  monto: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

/** Vista previa de cancelar una compra PAGADA por salir (HU-18). */
export class CancelacionCompraDto {
  cancelable: boolean;
  /** Mensaje de `HU18-V3`; nulo si se puede cancelar. */
  motivoNoCancelable: string | null;
  /** Lo que se reintegraría; nulo si no es cancelable. */
  reintegroPrevisto: ReintegroDto | null;
  /** Algún viajero tiene el check-in confirmado: el diálogo avisa que su pasabordo quedará anulado (HU23-V15). */
  conCheckin: boolean;
}

/** Detalle de una reserva (GET /api/reservas/:id y respuestas de confirmar y cancelar). */
export class ReservaDto {
  id: string;
  codigo: string;
  etiqueta: EtiquetaReserva;
  vuelo: VueloReservaDto;
  clase: Clase;
  viajeros: ViajeroReservaDto[];
  /** Dígitos enteros (DAT-3): el precio congelado de un tiquete. */
  precioTiquete: string;
  porcentajeDescuento: number;
  pasajeros: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
  /** ISO 8601. */
  fechaCreacion: string;
  /** Nulo en una compra directa (nunca fue reserva). */
  fechaVencimiento: string | null;
  fechaCancelacion: string | null;
  /** ISO 8601; solo PAGADA. */
  fechaPago: string | null;
  /** Costo de la clase sin promoción, dígitos enteros (DAT-3). */
  costoTiquete: string;
  /** Solo RESERVADA vigente: precio de hoy por tiquete (aviso del precio congelado); nulo en las demás. */
  precioActualTiquete: string | null;
  /** Verdadero con la etiqueta RESERVADA. */
  puedeCancelar: boolean;
  /** Verdadero con una RESERVADA vigente. */
  puedePagar: boolean;
  /** PAGO y REINTEGRO de la compra (y de sus antecesoras); vacío si no es compra. */
  movimientos: MovimientoReservaDto[];
  /** Verdadero si hubo pago (`fecha_pago` no nulo): es una compra, también la derivada de V10. */
  esCompra: boolean;
  /** Solo PAGADA con el vuelo por salir; nulo en las demás. */
  cancelacionCompra: CancelacionCompraDto | null;
  /** Compra CANCELADA por el cliente: su propio REINTEGRO (clarificación 4); nulo en las demás. */
  cancelacionCliente: CancelacionClienteDto | null;
  /** CANCELADA_AEROLINEA, o reserva sin pagar cancelada por fuerza mayor (V11); nulo en las demás. */
  cancelacionAerolinea: CancelacionAerolineaDto | null;
  /** Reserva de la que viene esta compra (V10, clarificación 7); nulo si no viene de otra. */
  origen: ReferenciaCompraDto | null;
  /** Solo ELIGE_SOLUCION (020): hasta cuándo puede elegir; nulo en las demás. */
  solucion: SolucionPendienteDto | null;
  /** Solo REEMBOLSADA_AUTOMATICAMENTE (020); nulo en las demás. */
  reembolsoAutomatico: ReembolsoAutomaticoDto | null;
}

export class SolucionPendienteDto {
  /** ISO 8601: salida del vuelo cancelado menos 1 h (nacional) o 3 h (internacional). */
  plazo: string;
  /** Verdadero mientras la página de elegir la solución acepta la confirmación. */
  puedeElegir: boolean;
}

/**
 * Cómo se reembolsó sin que el comprador eligiera (020): `EN_PROCESO` (plazo
 * vencido que la tarea aún no procesó), `VENCIDO` (lo reembolsó la tarea) o
 * `SIN_VENTANA` (el vuelo se canceló con el plazo ya vencido). El frontend arma
 * el texto con estos datos.
 */
export class ReembolsoAutomaticoDto {
  tipo: 'EN_PROCESO' | 'VENCIDO' | 'SIN_VENTANA';
  /** Dígitos enteros (DAT-3): lo reembolsado o por reembolsar. */
  monto: string;
  /** Tarjeta del PAGO de la cadena. */
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
  /** ISO 8601: cuándo se reembolsó; nulo en `EN_PROCESO`. */
  fecha: string | null;
}

export class CancelacionClienteDto {
  /** ISO 8601. */
  fecha: string;
  /** Dígitos enteros (DAT-3). */
  monto: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

export class CancelacionAerolineaDto {
  /** Lo que escribió el administrador; nulo si no se puede leer de la noticia. */
  motivo: string | null;
}

/** Respuesta de POST /api/reservas: una reserva por vuelo, en el orden de la petición. */
export class ReservasCreadasDto {
  reservas: ReservaDto[];
}

export class VueloListaReservaDto {
  codigo: number;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
}

/** Una reserva en la pestaña Reservas de «Mis viajes». */
export class ReservaListaDto {
  id: string;
  codigo: string;
  vuelo: VueloListaReservaDto;
  clase: Clase;
  pasajeros: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
  /** ISO 8601. */
  fechaVencimiento: string;
  venceHoy: boolean;
}

/** Respuesta de GET /api/reservas. */
export class PaginaReservasDto {
  elementos: ReservaListaDto[];
  total: number;
  pagina: number;
  tamano: number;
}
