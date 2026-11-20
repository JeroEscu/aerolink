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
import { esVisible } from '../../vuelos/dominio/estado-efectivo';
import { HORAS_VIGENCIA_RESERVA } from '../constantes-reservas';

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
