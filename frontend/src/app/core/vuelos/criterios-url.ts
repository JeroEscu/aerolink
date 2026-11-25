import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  MAX_PASAJEROS_BUSQUEDA,
  OrdenBusqueda,
} from '../modelos/busqueda';
import { ClaseVuelo, TipoVuelo } from '../modelos/vuelo';

/** Lo que la pantalla de búsqueda guarda en la URL. */
export interface EstadoUrl {
  criterios: CriteriosBusqueda;
  orden: OrdenBusqueda;
  pagina: number;
}

/** Lo mínimo de `ParamMap` que se necesita (facilita las pruebas). */
export interface ParametrosUrl {
  get(nombre: string): string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const ENTERO = /^\d{1,15}$/;
const ORDENES: OrdenBusqueda[] = ['SALIDA', 'PRECIO_ASC', 'PRECIO_DESC'];
const CLASES: ClaseVuelo[] = ['ECONOMICA', 'PRIMERA'];
const TIPOS: TipoVuelo[] = ['NACIONAL', 'INTERNACIONAL'];

const idValido = (v: string | null): string => (v !== null && UUID.test(v) ? v : '');

export function fechaValida(v: string | null): string {
  const m = v === null ? null : FECHA.exec(v);
  if (m === null) {
    return '';
  }
  const fecha = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const real =
    fecha.getFullYear() === Number(m[1]) &&
    fecha.getMonth() === Number(m[2]) - 1 &&
    fecha.getDate() === Number(m[3]);
  return real ? (v as string) : '';
}

const horaValida = (v: string | null): string => (v !== null && HORA.test(v) ? v : '');

export function enteroEntre(v: string | null, minimo: number, maximo: number): number | null {
  if (v === null || !ENTERO.test(v)) {
    return null;
  }
  const n = Number(v);
  return n >= minimo && n <= maximo ? n : null;
}

function enumValido<T extends string>(v: string | null, validos: T[]): T | null {
  return validos.find((x) => x === v) ?? null;
}

/**
 * Criterios, orden y página a partir de la URL. Todo valor que la API rechazaría se descarta (la
 * pantalla nunca manda una consulta inválida); si la fecha o la hora final quedan antes de la
 * inicial, se descarta la final.
 */
export function estadoDeUrl(params: ParametrosUrl): EstadoUrl {
  const fechaDesde = fechaValida(params.get('fechaDesde'));
  let fechaHasta = fechaValida(params.get('fechaHasta'));
  if (fechaDesde !== '' && fechaHasta !== '' && fechaHasta < fechaDesde) {
    fechaHasta = '';
  }
  const horaDesde = horaValida(params.get('horaDesde'));
  let horaHasta = horaValida(params.get('horaHasta'));
  if (horaDesde !== '' && horaHasta !== '' && horaHasta < horaDesde) {
    horaHasta = '';
  }
  return {
    criterios: {
      origen: idValido(params.get('origen')),
      destino: idValido(params.get('destino')),
      fechaDesde,
      fechaHasta,
      horaDesde,
      horaHasta,
      precioMinimo: enteroEntre(params.get('precioMinimo'), 1, 99_999_999),
      precioMaximo: enteroEntre(params.get('precioMaximo'), 1, 99_999_999),
      clase: enumValido(params.get('clase'), CLASES),
      tipo: enumValido(params.get('tipo'), TIPOS),
      duracionMaxima: enteroEntre(params.get('duracionMaxima'), 1, 24),
      pasajeros: enteroEntre(params.get('pasajeros'), 1, MAX_PASAJEROS_BUSQUEDA) ?? 1,
      codigo: enteroEntre(params.get('codigo'), 1, 999_999_999),
    },
    orden: enumValido(params.get('orden'), ORDENES) ?? 'SALIDA',
    pagina: enteroEntre(params.get('pagina'), 1, 1_000_000) ?? 1,
  };
}

/** Solo los criterios que difieren de los valores por defecto, con los nombres de la API. */
export function parametrosDeCriterios(c: CriteriosBusqueda): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const clave of [
    'origen',
    'destino',
    'fechaDesde',
    'fechaHasta',
    'horaDesde',
    'horaHasta',
  ] as const) {
    if (c[clave] !== CRITERIOS_VACIOS[clave]) {
      salida[clave] = c[clave];
    }
  }
  for (const clave of ['precioMinimo', 'precioMaximo', 'duracionMaxima', 'codigo'] as const) {
    const valor = c[clave];
    if (valor !== null) {
      salida[clave] = String(valor);
    }
  }
  if (c.clase !== null) {
    salida['clase'] = c.clase;
  }
  if (c.tipo !== null) {
    salida['tipo'] = c.tipo;
  }
  if (c.pasajeros !== 1) {
    salida['pasajeros'] = String(c.pasajeros);
  }
  return salida;
}

/** Parámetros de la URL del navegador (`/vuelos?...`). Sin valores por defecto. */
export function parametrosDeUrl(
  criterios: CriteriosBusqueda,
  orden: OrdenBusqueda,
  pagina: number,
): Record<string, string> {
  const salida = parametrosDeCriterios(criterios);
  if (orden !== 'SALIDA') {
    salida['orden'] = orden;
  }
  if (pagina > 1) {
    salida['pagina'] = String(pagina);
  }
  return salida;
}

/** Parámetros de `GET /api/vuelos`: los mismos que los de la URL. */
export function parametrosDeApi(
  criterios: CriteriosBusqueda,
  orden: OrdenBusqueda,
  pagina: number,
): Record<string, string> {
  return parametrosDeUrl(criterios, orden, pagina);
}

/** `dd/MM/aaaa` (formato de la API para las fechas de un vuelo) a `AAAA-MM-DD`; '' si no encaja. */
export function fechaVueloAIso(fecha: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha);
  return m === null ? '' : fechaValida(`${m[3]}-${m[2]}-${m[1]}`);
}
