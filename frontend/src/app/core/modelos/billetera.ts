import { formatoPesos } from './vuelo';

/** Contrato de `/api/billetera` (plan 016 §5). El dinero viaja como cadena de dígitos enteros. */
export type TipoTarjeta = 'CREDITO' | 'DEBITO';
export type TipoMovimiento = 'RECARGA' | 'PAGO' | 'REINTEGRO';

export interface Tarjeta {
  id: string;
  tipo: TipoTarjeta;
  /** Nunca llega el número completo */
  ultimos4: string;
  titular: string;
  /** AAAA-MM */
  vencimiento: string;
  vencida: boolean;
  saldo: string;
}

export interface Movimiento {
  id: string;
  tipo: TipoMovimiento;
  monto: string;
  /** ISO 8601 */
  fecha: string;
  saldoPosterior: string;
  /** null en una RECARGA */
  reserva: { id: string; codigo: string; origen: string; destino: string } | null;
}

/** `GET /api/billetera`: un menor recibe la lista igual; la pantalla decide con `menorDeEdad`. */
export interface Billetera {
  menorDeEdad: boolean;
  tarjetas: Tarjeta[];
}

export interface PaginaMovimientos {
  elementos: Movimiento[];
  total: number;
  pagina: number;
  tamano: number;
}

/** Cuerpo de `POST /api/billetera/tarjetas`. El número va sin espacios. */
export interface DatosRegistrarTarjeta {
  tipo: TipoTarjeta;
  numero: string;
  mesVencimiento: number;
  anioVencimiento: number;
  titular: string;
  /** Se omite si el cliente no escribe saldo inicial */
  saldoInicial?: number;
}

/** Respuesta 201 de `POST /api/billetera/tarjetas/:id/recargas`. */
export interface RespuestaRecarga {
  tarjeta: Tarjeta;
  movimiento: Movimiento;
}

/** Aviso de éxito que viaja en el estado de la navegación hacia `/billetera`. */
export interface AvisoBilletera {
  titulo: string;
  texto: string;
}

export function textoTipoTarjeta(tipo: TipoTarjeta): string {
  return tipo === 'CREDITO' ? 'Crédito' : 'Débito';
}

/** «Débito •••• 4417» (nunca el número completo). */
export function datoTarjeta(t: Pick<Tarjeta, 'tipo' | 'ultimos4'>): string {
  return `${textoTipoTarjeta(t.tipo)} •••• ${t.ultimos4}`;
}

/** `AAAA-MM` pasa a `MM/AAAA`. */
export function textoVencimiento(vencimiento: string): string {
  const [anio, mes] = vencimiento.split('-');
  return `${mes}/${anio}`;
}

/** Saldo o monto de la API (cadena de dígitos) en pesos: «$ 1.485.000». */
export function pesosDeCadena(valor: string): string {
  return formatoPesos(Number(valor));
}
