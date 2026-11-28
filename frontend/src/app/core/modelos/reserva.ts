import { TipoDocumento, Genero } from '../formularios/validadores';
import { ClaseVuelo, HoraVuelo, TipoVuelo } from './vuelo';

/** Contrato de `/api/reservas` (plan 017 §5). El dinero viaja como cadena de dígitos enteros. */

/** Un viajero tal como se envía a la API (un registro por tiquete). */
export interface ViajeroEntrada {
  tipoDocumento: TipoDocumento;
  documento: string;
  nombres: string;
  apellidos: string;
  /** AAAA-MM-DD */
  fechaNacimiento: string;
  genero: Genero;
  generoOtro?: string;
  telefono: string;
  correo: string;
  nombreContacto: string;
  telefonoContacto: string;
}

/** Un vuelo pedido para cotizar: `[0]` es la ida y `[1]`, el regreso. */
export interface VueloPedido {
  codigo: number;
  clase: ClaseVuelo;
}

export interface PedidoCotizacion {
  pasajeros: number;
  vuelos: VueloPedido[];
}

export interface VueloCotizado {
  codigo: number;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  llegada: HoraVuelo;
  duracionMinutos: number;
  clase: ClaseVuelo;
  precioTiquete: string;
  porcentajeDescuento: number;
  subtotal: string;
  /** ISO 8601: cuándo vencería la reserva si se creara ahora */
  vencimientoEstimado: string;
}

export interface Cotizacion {
  vuelos: VueloCotizado[];
  total: string;
}

/** Cuerpo de `POST /api/reservas`: el precio que vio el cliente viaja con cada vuelo. */
export interface PedidoReserva {
  vuelos: { codigo: number; clase: ClaseVuelo; precioTiquete: string }[];
  viajeros: ViajeroEntrada[];
}

/**
 * Etiqueta derivada de una reserva o compra (L4); REALIZADA y CANCELADA_AEROLINEA llegan con la 019,
 * ELIGE_SOLUCION y REEMBOLSADA_AUTOMATICAMENTE con la 020.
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

/** Etiquetas que puede traer una entrada del Historial. */
export type EtiquetaHistorial = Extract<
  EtiquetaReserva,
  'VENCIDA' | 'CANCELADA' | 'REALIZADA' | 'CANCELADA_AEROLINEA' | 'REEMBOLSADA_AUTOMATICAMENTE'
>;

/** Etiquetas que puede traer una compra de la pestaña Compras. */
export type EtiquetaCompra = Extract<EtiquetaReserva, 'PAGADA' | 'ELIGE_SOLUCION'>;

/** Reserva pendiente de solución (020): hasta cuándo puede elegir el comprador. */
export interface SolucionPendiente {
  /** ISO 8601 */
  plazo: string;
  puedeElegir: boolean;
}

/** Cómo se reembolsó sin que el comprador eligiera (020); el texto lo arma el detalle. */
export interface ReembolsoAutomatico {
  tipo: 'EN_PROCESO' | 'VENCIDO' | 'SIN_VENTANA';
  monto: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
  /** ISO 8601; nulo en `EN_PROCESO` */
  fecha: string | null;
}

export type TipoSolucion = 'REINTEGRAR' | 'REUBICAR' | 'REPROGRAMAR';

/** Otra compra del mismo cliente a la que enlaza el detalle (la nueva o la de origen). */
export interface ReferenciaCompra {
  id: string;
  codigo: string;
}

/**
 * Solución de fuerza mayor de un viajero (plan 019 §5.3). Todas las claves llegan siempre, con nulo
 * cuando no aplican: `monto` y `tarjeta` solo con REINTEGRAR; `vueloNuevo` y `compraNueva`, con
 * REUBICAR y REPROGRAMAR.
 */
export interface SolucionViajero {
  tipo: TipoSolucion;
  /** ISO 8601: cuándo se resolvió */
  fecha: string;
  monto: string | null;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string } | null;
  vueloNuevo: { codigo: number; origen: string; destino: string; salida: HoraVuelo } | null;
  compraNueva: ReferenciaCompra | null;
}

export interface ViajeroReserva {
  /** Con él se descarga el pasabordo (HU-23) */
  idTiquete: string;
  nombres: string;
  apellidos: string;
  tipoDocumento: string;
  documento: string;
  /** Nulo si su tiquete no tuvo fuerza mayor */
  solucion: SolucionViajero | null;
  /** Fila y letra de su silla («14C»); nulo si aún no tiene */
  silla: string | null;
  /** Check-in del viajero en una compra vigente; nulo si la compra no está vigente (`HU23-V14`) */
  checkin: 'CONFIRMADO' | 'PENDIENTE' | null;
}

/** PAGO o REINTEGRO de una compra, con la tarjeta que se usó (018 §5.10). */
export interface MovimientoReserva {
  tipo: 'PAGO' | 'REINTEGRO';
  monto: string;
  /** ISO 8601 */
  fecha: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

/** Lo que se reintegra al cancelar una compra (plan 019 §5.1). Monto en dígitos enteros. */
export interface Reintegro {
  monto: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

/** Vista previa de cancelar una compra PAGADA por salir (plan 019 §5.3, `HU18-V1` y `HU18-V3`). */
export interface CancelacionCompra {
  cancelable: boolean;
  /** Mensaje de `HU18-V3`; nulo si se puede cancelar */
  motivoNoCancelable: string | null;
  /** Lo que se reintegraría; nulo si no es cancelable */
  reintegroPrevisto: Reintegro | null;
  /** Algún viajero tiene el check-in confirmado: el diálogo avisa que su pasabordo quedará anulado (`HU23-V15`) */
  conCheckin: boolean;
}

export interface Reserva {
  id: string;
  codigo: string;
  etiqueta: EtiquetaReserva;
  vuelo: {
    codigo: number;
    tipo: TipoVuelo;
    origen: string;
    destino: string;
    salida: HoraVuelo;
    llegada: HoraVuelo;
    duracionMinutos: number;
  };
  clase: ClaseVuelo;
  viajeros: ViajeroReserva[];
  precioTiquete: string;
  porcentajeDescuento: number;
  pasajeros: number;
  total: string;
  /** ISO 8601 */
  fechaCreacion: string;
  /** Nulo en una compra directa (nunca fue reserva) */
  fechaVencimiento: string | null;
  fechaCancelacion: string | null;
  /** ISO 8601; solo PAGADA */
  fechaPago: string | null;
  /** Costo de la clase sin promoción (para el tachado) */
  costoTiquete: string;
  /** Solo RESERVADA vigente: precio de hoy por tiquete */
  precioActualTiquete: string | null;
  puedeCancelar: boolean;
  /** Verdadero con una RESERVADA vigente */
  puedePagar: boolean;
  /** PAGO y REINTEGRO de la compra (y de su cadena de origen); vacío si no es compra */
  movimientos: MovimientoReserva[];
  /** Verdadero si hubo pago: es una compra (también la derivada de una fuerza mayor) */
  esCompra: boolean;
  /** Solo PAGADA con el vuelo por salir; nulo en las demás */
  cancelacionCompra: CancelacionCompra | null;
  /** Compra cancelada por el cliente: su reintegro (nota de la clarificación 4) */
  cancelacionCliente: { fecha: string; monto: string; tarjeta: Reintegro['tarjeta'] } | null;
  /** Vuelo cancelado por fuerza mayor (CANCELADA_AEROLINEA o reserva cancelada por V11) */
  cancelacionAerolinea: { motivo: string | null } | null;
  /** La compra de la que viene, si nació de una reubicación o reprogramación (clarificación 7) */
  origen: ReferenciaCompra | null;
  /** Solo ELIGE_SOLUCION (020); nulo en las demás */
  solucion: SolucionPendiente | null;
  /** Solo REEMBOLSADA_AUTOMATICAMENTE (020); nulo en las demás */
  reembolsoAutomatico: ReembolsoAutomatico | null;
}

export interface RespuestaReservas {
  reservas: Reserva[];
}

export interface ReservaLista {
  id: string;
  codigo: string;
  vuelo: { codigo: number; origen: string; destino: string; salida: HoraVuelo };
  clase: ClaseVuelo;
  pasajeros: number;
  total: string;
  /** ISO 8601 */
  fechaVencimiento: string;
  venceHoy: boolean;
}

/** Un viajero con el check-in confirmado, para «Descargar pasabordo» (`HU23-V13`). */
export interface PasabordoCompra {
  idTiquete: string;
  nombre: string;
  /** Fila y letra, «14C» */
  silla: string;
}

/**
 * Check-in de una compra (plan 022 §6.8): `DISPONIBLE` muestra «Check-in online»; `NO_HABILITADO`, la
 * fecha de apertura; `COMPLETO`, «Descargar pasabordo»; `NO_APLICA`, nada (ventana cerrada o vuelo cancelado).
 */
export interface CheckinCompra {
  estado: 'DISPONIBLE' | 'NO_HABILITADO' | 'COMPLETO' | 'NO_APLICA';
  /** Solo en `NO_HABILITADO`, en la zona del origen */
  apertura: HoraVuelo | null;
  /** Algún viajero ya hizo el check-in */
  conCheckin: boolean;
  /** Los viajeros con el check-in confirmado, con su silla */
  pasabordos: PasabordoCompra[];
}

/** Una compra de la pestaña Compras (`GET /api/compras`, plan 018 §5.9). */
export interface CompraLista {
  id: string;
  codigo: string;
  vuelo: { codigo: number; origen: string; destino: string; salida: HoraVuelo };
  clase: ClaseVuelo;
  pasajeros: number;
  total: string;
  /** Faltan más de 1 hora para la salida (L2); falso en ELIGE_SOLUCION */
  cancelable: boolean;
  /** PAGADA, o ELIGE_SOLUCION si el vuelo se canceló y aún puede elegir (020) */
  etiqueta: EtiquetaCompra;
  /** ISO 8601: hasta cuándo puede elegir; nulo si no es ELIGE_SOLUCION */
  plazoSolucion: string | null;
  checkin: CheckinCompra;
}

export interface PaginaCompras {
  elementos: CompraLista[];
  total: number;
  pagina: number;
  tamano: number;
}

/** Una entrada del Historial (`GET /api/historial`, plan 019 §5.2). */
export interface HistorialItem {
  id: string;
  codigo: string;
  etiqueta: EtiquetaHistorial;
  vuelo: { codigo: number; origen: string; destino: string; salida: HoraVuelo };
  clase: ClaseVuelo;
  pasajeros: number;
  total: string;
}

export interface PaginaHistorial {
  elementos: HistorialItem[];
  total: number;
  pagina: number;
  tamano: number;
}

export interface PaginaReservas {
  elementos: ReservaLista[];
  total: number;
  pagina: number;
  tamano: number;
}

export const TEXTO_CLASE: Record<ClaseVuelo, string> = {
  ECONOMICA: 'Económica',
  PRIMERA: 'Primera clase',
};

/** «1 pasajero» o «3 pasajeros». */
export function textoPasajeros(n: number): string {
  return n === 1 ? '1 pasajero' : `${n} pasajeros`;
}

const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** «17/11/2026 a las 09:41», en hora de Colombia, a partir de un ISO 8601. */
export function textoFechaHora(iso: string): string {
  const partes = FORMATO_FECHA_HORA.formatToParts(new Date(iso));
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('day')}/${valor('month')}/${valor('year')} a las ${valor('hour')}:${valor('minute')}`;
}

/** «17/11/2026», en hora de Colombia, a partir de un ISO 8601. */
export function textoFecha(iso: string): string {
  return textoFechaHora(iso).split(' a las ')[0];
}

/** «14/11/2026 · 18:20», en hora de Colombia, a partir de un ISO 8601 (movimientos de la tarjeta). */
export function textoFechaHoraCorta(iso: string): string {
  return textoFechaHora(iso).replace(' a las ', ' · ');
}

/** «Paga antes del 17/11/2026 a las 09:41», en hora de Colombia. */
export function textoPagaAntes(iso: string): string {
  return `Paga antes del ${textoFechaHora(iso)}`;
}

/**
 * Aviso que viaja en el estado de la navegación hacia el detalle (`/mis-viajes/:id`) tras elegir la
 * solución de una fuerza mayor (`avisoDetalle`): de éxito, o de aviso si ya no había nada que elegir.
 */
export interface AvisoDetalleReserva {
  tipo: 'exito' | 'aviso';
  texto: string;
}

/** Aviso de éxito que viaja en el estado de la navegación hacia `/mis-viajes`. */
export interface AvisoMisViajes {
  titulo: string;
  texto: string;
}
