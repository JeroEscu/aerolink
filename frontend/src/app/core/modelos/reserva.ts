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

export type EtiquetaReserva = 'RESERVADA' | 'VENCIDA' | 'CANCELADA';

export interface ViajeroReserva {
  nombres: string;
  apellidos: string;
  tipoDocumento: string;
  documento: string;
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
  fechaVencimiento: string;
  fechaCancelacion: string | null;
  puedeCancelar: boolean;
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

/** «Paga antes del 17/11/2026 a las 09:41», en hora de Colombia. */
export function textoPagaAntes(iso: string): string {
  return `Paga antes del ${textoFechaHora(iso)}`;
}

/** Aviso de éxito que viaja en el estado de la navegación hacia `/mis-viajes`. */
export interface AvisoMisViajes {
  titulo: string;
  texto: string;
}
