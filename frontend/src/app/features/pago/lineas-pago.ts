import { TIPOS_DOCUMENTO } from '../../core/formularios/validadores';
import { ContinuacionCarrito } from '../../core/modelos/carrito';
import { Cotizacion, Reserva, ViajeroEntrada } from '../../core/modelos/reserva';
import { ClaseVuelo } from '../../core/modelos/vuelo';

/** Una fila de «Tu compra»: un vuelo con su fecha, clase, pasajeros × precio y subtotal. */
export interface LineaPago {
  codigo: number;
  origen: string;
  destino: string;
  /** «23/11/2026 · 07:30» */
  fechaHora: string;
  clase: ClaseVuelo;
  pasajeros: number;
  /** Precio por tiquete, dígitos enteros */
  precio: string;
  subtotal: string;
}

interface VueloConHora {
  codigo: number;
  origen: string;
  destino: string;
  salida: { fecha: string; hora: string };
  clase: ClaseVuelo;
  precioTiquete: string;
  subtotal: string;
}

export function lineasDeContinuacion(c: ContinuacionCarrito): LineaPago[] {
  return c.vuelos.map((v) => ({
    codigo: v.codigo,
    origen: v.origen,
    destino: v.destino,
    fechaHora: `${v.salida.fecha} · ${v.salida.hora}`,
    clase: v.clase,
    pasajeros: v.pasajeros,
    precio: v.precioTiquete,
    subtotal: v.subtotal,
  }));
}

export function lineasDeCotizacion(c: Cotizacion, pasajeros: number): LineaPago[] {
  return (c.vuelos as VueloConHora[]).map((v) => ({
    codigo: v.codigo,
    origen: v.origen,
    destino: v.destino,
    fechaHora: `${v.salida.fecha} · ${v.salida.hora}`,
    clase: v.clase,
    pasajeros,
    precio: v.precioTiquete,
    subtotal: v.subtotal,
  }));
}

/** Las reservas se pagan a su precio congelado (K3, J10). */
export function lineasDeReservas(reservas: Reserva[]): LineaPago[] {
  return reservas.map((r) => ({
    codigo: r.vuelo.codigo,
    origen: r.vuelo.origen,
    destino: r.vuelo.destino,
    fechaHora: `${r.vuelo.salida.fecha} · ${r.vuelo.salida.hora}`,
    clase: r.clase,
    pasajeros: r.pasajeros,
    precio: r.precioTiquete,
    subtotal: r.total,
  }));
}

/** Un precio por tiquete que cambió entre dos cotizaciones. */
export interface VueloCambiado {
  codigo: number;
  antes: string;
  ahora: string;
}

export interface CambioDePrecio {
  totalAntes: string;
  totalAhora: string;
  /** Nuevo total − total anterior; puede ser negativo */
  diferencia: string;
  vuelos: VueloCambiado[];
}

/** Compara lo que se mostró con la cotización nueva; `null` si ningún precio cambió. */
export function cambioDePrecio(
  antes: { codigo: number; precioTiquete: string }[],
  totalAntes: string,
  ahora: { codigo: number; precioTiquete: string }[],
  totalAhora: string,
): CambioDePrecio | null {
  const vuelos = ahora
    .map((v) => ({
      codigo: v.codigo,
      antes: antes.find((a) => a.codigo === v.codigo)?.precioTiquete ?? v.precioTiquete,
      ahora: v.precioTiquete,
    }))
    .filter((v) => v.antes !== v.ahora);
  if (vuelos.length === 0) {
    return null;
  }
  return {
    totalAntes,
    totalAhora,
    diferencia: (BigInt(totalAhora) - BigInt(totalAntes)).toString(),
    vuelos,
  };
}

const ABREVIATURA = new Map<string, string>(TIPOS_DOCUMENTO.map((t) => [t.valor, t.abreviatura]));

/**
 * Mensaje de J4 con los datos que el propio cliente escribió (HU17-V13): «El documento C.C. 1088254763
 * (Camila Restrepo Gil) ya tiene un tiquete en el vuelo 1056.». Devuelve `null` si el campo del servidor
 * no señala un viajero conocido o no se sabe el vuelo.
 */
export function mensajeDocumentoRepetido(
  campo: string,
  viajerosPorItem: (ViajeroEntrada[] | null)[],
  codigosDeVuelo: (number | null)[],
): string | null {
  const m = /^(?:items\.(\d+)\.)?viajeros\.(\d+)\.documento$/.exec(campo);
  if (m === null) {
    return null;
  }
  const item = m[1] === undefined ? 0 : Number(m[1]);
  const v = viajerosPorItem[item]?.[Number(m[2])];
  const vuelo = codigosDeVuelo[item];
  if (v === undefined || vuelo === null || vuelo === undefined) {
    return null;
  }
  const tipo = ABREVIATURA.get(v.tipoDocumento) ?? v.tipoDocumento;
  return `El documento ${tipo} ${v.documento} (${v.nombres} ${v.apellidos}) ya tiene un tiquete en el vuelo ${vuelo}.`;
}
