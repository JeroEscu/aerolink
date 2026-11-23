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

export type EtiquetaReserva = 'RESERVADA' | 'VENCIDA' | 'CANCELADA' | 'PAGADA';

export interface ViajeroReserva {
  nombres: string;
  apellidos: string;
  tipoDocumento: string;
  documento: string;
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
  /** PAGO y REINTEGRO de la compra; vacío salvo PAGADA */
  movimientos: MovimientoReserva[];
  /** Verdadero si hubo pago: es una compra (también la derivada de una fuerza mayor) */
  esCompra: boolean;
  /** Solo PAGADA con el vuelo por salir; nulo en las demás */
  cancelacionCompra: CancelacionCompra | null;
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

/** Una compra de la pestaña Compras (`GET /api/compras`, plan 018 §5.9). */
export interface CompraLista {
  id: string;
  codigo: string;
  vuelo: { codigo: number; origen: string; destino: string; salida: HoraVuelo };
  clase: ClaseVuelo;
  pasajeros: number;
  total: string;
  /** Faltan más de 1 hora para la salida (L2) */
  cancelable: boolean;
}

export interface PaginaCompras {
  elementos: CompraLista[];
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

/** «14/11/2026 · 18:20», en hora de Colombia, a partir de un ISO 8601 (movimientos de la tarjeta). */
export function textoFechaHoraCorta(iso: string): string {
  return textoFechaHora(iso).replace(' a las ', ' · ');
}

/** «Paga antes del 17/11/2026 a las 09:41», en hora de Colombia. */
export function textoPagaAntes(iso: string): string {
  return `Paga antes del ${textoFechaHora(iso)}`;
}

/** Aviso de éxito que viaja en el estado de la navegación hacia `/mis-viajes`. */
export interface AvisoMisViajes {
  titulo: string;
  texto: string;
}
