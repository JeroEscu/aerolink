import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  EstadoIdaYVuelta,
  PasoIdaYVuelta,
} from '../modelos/busqueda';
import { RUTA_BUSCAR_VUELOS } from '../rutas';
import {
  enteroEntre,
  estadoDeUrl,
  fechaValida,
  parametrosDeApi,
  parametrosDeCriterios,
  ParametrosUrl,
} from './criterios-url';

/** Valor de `viaje` en la URL y de `tipoViaje` en la API. */
export const VIAJE_IDA_Y_VUELTA = 'IDA_Y_VUELTA';

const BASE = 'http://aerolink.invalid';

/** ¿La URL pide la búsqueda de ida y vuelta (`viaje=IDA_Y_VUELTA`)? */
export function esModoIdaYVuelta(params: ParametrosUrl): boolean {
  return params.get('viaje') === VIAJE_IDA_Y_VUELTA;
}

/**
 * Estado de ida y vuelta a partir de la URL. Todo valor inválido se descarta (como en
 * `criterios-url.ts`); `vuelta` sin `ida` también. La URL de este modo no usa `fechaDesde`,
 * `fechaHasta`, `codigo` ni `regreso`.
 */
export function estadoIdaYVuelta(params: ParametrosUrl): EstadoIdaYVuelta {
  const base = estadoDeUrl(params);
  const ida = enteroEntre(params.get('ida'), 1, 999_999_999);
  const vuelta = ida === null ? null : enteroEntre(params.get('vuelta'), 1, 999_999_999);
  return {
    criterios: { ...base.criterios, fechaDesde: '', fechaHasta: '', codigo: null },
    fechaIda: fechaValida(params.get('fechaIda')),
    fechaRegreso: fechaValida(params.get('fechaRegreso')),
    orden: base.orden,
    pagina: base.pagina,
    ida,
    vuelta,
  };
}

/** Ida y regreso con fecha, y el regreso no es anterior a la ida; si no, la URL está incompleta. */
export function busquedaCompleta(e: EstadoIdaYVuelta): boolean {
  return e.fechaIda !== '' && e.fechaRegreso !== '' && e.fechaRegreso >= e.fechaIda;
}

/** Sin `ida`, paso 1; con `ida` y sin `vuelta`, paso 2; con los dos, el resumen. */
export function pasoDe(e: EstadoIdaYVuelta): PasoIdaYVuelta {
  if (e.ida === null) {
    return 'IDA';
  }
  return e.vuelta === null ? 'REGRESO' : 'RESUMEN';
}

/** Parámetros de la URL de `/vuelos` para este estado. Sin valores por defecto. */
export function parametrosIdaYVuelta(e: EstadoIdaYVuelta): Record<string, string> {
  const salida: Record<string, string> = {
    viaje: VIAJE_IDA_Y_VUELTA,
    ...parametrosDeCriterios({ ...e.criterios, fechaDesde: '', fechaHasta: '', codigo: null }),
  };
  if (e.fechaIda !== '') {
    salida['fechaIda'] = e.fechaIda;
  }
  if (e.fechaRegreso !== '') {
    salida['fechaRegreso'] = e.fechaRegreso;
  }
  if (e.orden !== 'SALIDA') {
    salida['orden'] = e.orden;
  }
  if (e.pagina > 1) {
    salida['pagina'] = String(e.pagina);
  }
  if (e.ida !== null) {
    salida['ida'] = String(e.ida);
  }
  if (e.vuelta !== null) {
    salida['vuelta'] = String(e.vuelta);
  }
  return salida;
}

/** Criterios sin los cinco filtros (ni el código): ruta, pasajeros y fechas tal como estén. */
function sinFiltros(c: CriteriosBusqueda): CriteriosBusqueda {
  return {
    ...CRITERIOS_VACIOS,
    origen: c.origen,
    destino: c.destino,
    pasajeros: c.pasajeros,
  };
}

function codigoDeIda(e: EstadoIdaYVuelta): string {
  if (e.ida === null) {
    throw new Error('Falta el vuelo de ida (`ida`) para esta consulta.');
  }
  return String(e.ida);
}

function codigoDeVuelta(e: EstadoIdaYVuelta): string {
  if (e.vuelta === null) {
    throw new Error('Falta el vuelo de regreso (`vuelta`) para esta consulta.');
  }
  return String(e.vuelta);
}

/** Paso 1: vuelos del día de ida, con filtros, orden y página (`tipoViaje` y `fechaRegreso`). */
export function consultaIda(e: EstadoIdaYVuelta): Record<string, string> {
  return {
    ...parametrosDeApi(
      { ...e.criterios, fechaDesde: e.fechaIda, fechaHasta: e.fechaIda, codigo: null },
      e.orden,
      e.pagina,
    ),
    tipoViaje: VIAJE_IDA_Y_VUELTA,
    fechaRegreso: e.fechaRegreso,
  };
}

/** Comprobación del vuelo de ida elegido: lo mismo sin filtros ni orden, con su código y `tamano=1`. */
export function consultaIdaElegida(e: EstadoIdaYVuelta): Record<string, string> {
  return {
    ...parametrosDeApi(
      {
        ...sinFiltros(e.criterios),
        fechaDesde: e.fechaIda,
        fechaHasta: e.fechaIda,
        codigo: Number(codigoDeIda(e)),
      },
      'SALIDA',
      1,
    ),
    tipoViaje: VIAJE_IDA_Y_VUELTA,
    fechaRegreso: e.fechaRegreso,
    tamano: '1',
  };
}

/** Paso 2: regreso del vuelo de ida el día de regreso, con filtros, orden y página. */
export function consultaRegreso(e: EstadoIdaYVuelta): Record<string, string> {
  return {
    ...parametrosDeApi(
      {
        ...e.criterios,
        origen: '',
        destino: '',
        fechaDesde: e.fechaRegreso,
        fechaHasta: e.fechaRegreso,
        codigo: null,
      },
      e.orden,
      e.pagina,
    ),
    regresoDe: codigoDeIda(e),
  };
}

/** Comprobación del vuelo de regreso elegido (resumen). */
export function consultaRegresoElegido(e: EstadoIdaYVuelta): Record<string, string> {
  return {
    ...parametrosDeApi(
      {
        ...sinFiltros(e.criterios),
        origen: '',
        destino: '',
        fechaDesde: e.fechaRegreso,
        fechaHasta: e.fechaRegreso,
        codigo: Number(codigoDeVuelta(e)),
      },
      'SALIDA',
      1,
    ),
    regresoDe: codigoDeIda(e),
    tamano: '1',
  };
}

/** «Modificar búsqueda»: parámetros con que el inicio se abre precargado. */
export function parametrosInicio(e: EstadoIdaYVuelta): Record<string, string> {
  const salida: Record<string, string> = { viaje: VIAJE_IDA_Y_VUELTA };
  if (e.criterios.origen !== '') {
    salida['origen'] = e.criterios.origen;
  }
  if (e.criterios.destino !== '') {
    salida['destino'] = e.criterios.destino;
  }
  if (e.fechaIda !== '') {
    salida['fechaIda'] = e.fechaIda;
  }
  if (e.fechaRegreso !== '') {
    salida['fechaRegreso'] = e.fechaRegreso;
  }
  if (e.criterios.pasajeros !== 1) {
    salida['pasajeros'] = String(e.criterios.pasajeros);
  }
  return salida;
}

/**
 * ¿`volverA` (URL desde la que se abrió la ficha) es una búsqueda de ida y vuelta? La ficha lo usa
 * para no ofrecer «Buscar regreso» (Clarificación 9).
 */
export function esBusquedaIdaYVuelta(url: unknown): boolean {
  if (typeof url !== 'string' || !url.startsWith('/')) {
    return false;
  }
  try {
    const u = new URL(url, BASE);
    return (
      u.origin === BASE &&
      u.pathname === RUTA_BUSCAR_VUELOS &&
      u.searchParams.get('viaje') === VIAJE_IDA_Y_VUELTA
    );
  } catch {
    return false;
  }
}
