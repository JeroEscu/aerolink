import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  EstadoModoViaje,
  FILTROS_REGRESO_VACIOS,
  FiltrosRegreso,
  PasoModoViaje,
  TipoViaje,
} from '../modelos/busqueda';
import {
  enteroEntre,
  estadoDeUrl,
  fechaValida,
  parametrosDeApi,
  parametrosDeCriterios,
  ParametrosUrl,
} from './criterios-url';
import { agregarFiltrosRegreso, filtrosRegresoDeUrl } from './viaje-abierto-url';

/** Valores de `viaje` en la URL y de `tipoViaje` en la API. */
export const VIAJE_SOLO_IDA: TipoViaje = 'SOLO_IDA';
export const VIAJE_IDA_Y_VUELTA: TipoViaje = 'IDA_Y_VUELTA';

/** El tipo de viaje de `viaje=` en la URL, o `null` si no es uno de los dos. */
export function tipoViajeDe(params: ParametrosUrl): TipoViaje | null {
  const viaje = params.get('viaje');
  return viaje === VIAJE_SOLO_IDA || viaje === VIAJE_IDA_Y_VUELTA ? viaje : null;
}

/** ¿La URL pide el flujo 1 (`viaje=SOLO_IDA` o `viaje=IDA_Y_VUELTA`)? */
export function esModoViaje(params: ParametrosUrl): boolean {
  return tipoViajeDe(params) !== null;
}

/** Los criterios del flujo 1 no llevan fechas (van en `fechaIda`/`fechaRegreso`), código ni tipo de vuelo. */
function criteriosDelModo(c: CriteriosBusqueda): CriteriosBusqueda {
  return { ...c, fechaDesde: '', fechaHasta: '', codigo: null, tipo: null };
}

/**
 * Estado del flujo 1 a partir de la URL. Todo valor inválido se descarta (como en
 * `criterios-url.ts`); `vuelta` sin `ida` también, y en solo ida `fechaRegreso` y `vuelta` se
 * ignoran. La URL de este modo no usa `tipo`, `codigo`, `regreso`, `fechaDesde` ni `fechaHasta`.
 * Los filtros del regreso (`rHoraDesde`…) solo cuentan en ida y vuelta con `ida`.
 */
export function estadoModoViaje(params: ParametrosUrl): EstadoModoViaje {
  const tipoViaje = tipoViajeDe(params) ?? VIAJE_SOLO_IDA;
  const soloIda = tipoViaje === VIAJE_SOLO_IDA;
  const base = estadoDeUrl(params);
  const ida = enteroEntre(params.get('ida'), 1, 999_999_999);
  const vuelta = ida === null || soloIda ? null : enteroEntre(params.get('vuelta'), 1, 999_999_999);
  return {
    tipoViaje,
    criterios: criteriosDelModo(base.criterios),
    fechaIda: fechaValida(params.get('fechaIda')),
    fechaRegreso: soloIda ? '' : fechaValida(params.get('fechaRegreso')),
    orden: base.orden,
    pagina: base.pagina,
    ida,
    vuelta,
    filtrosRegreso:
      ida === null || soloIda ? { ...FILTROS_REGRESO_VACIOS } : filtrosRegresoDeUrl(params),
  };
}

/**
 * Búsqueda completa: ruta con origen y destino distintos, fecha (de ida) y, en ida y vuelta,
 * regreso con fecha no anterior a la ida. Si no, la URL está incompleta y no se consulta.
 */
export function busquedaCompleta(e: EstadoModoViaje): boolean {
  const { origen, destino } = e.criterios;
  const rutaValida = origen !== '' && destino !== '' && origen !== destino;
  if (!rutaValida || e.fechaIda === '') {
    return false;
  }
  return e.tipoViaje === VIAJE_SOLO_IDA || (e.fechaRegreso !== '' && e.fechaRegreso >= e.fechaIda);
}

/**
 * Paso del flujo 1. Solo ida: sin `ida` la lista, con `ida` el resumen. Ida y vuelta: sin `ida`
 * la lista, con `ida` el regreso y con `vuelta` el resumen. Quien no puede elegir (administrador y
 * root) siempre ve la lista.
 */
export function pasoDe(e: EstadoModoViaje, puedeElegir = true): PasoModoViaje {
  if (!puedeElegir || e.ida === null) {
    return 'LISTA';
  }
  if (e.tipoViaje === VIAJE_SOLO_IDA) {
    return 'RESUMEN';
  }
  return e.vuelta === null ? 'REGRESO' : 'RESUMEN';
}

/** Parámetros de la URL de `/vuelos` para este estado. Sin valores por defecto. */
export function parametrosModoViaje(e: EstadoModoViaje): Record<string, string> {
  const salida: Record<string, string> = {
    viaje: e.tipoViaje,
    ...parametrosDeCriterios(criteriosDelModo(e.criterios)),
  };
  if (e.fechaIda !== '') {
    salida['fechaIda'] = e.fechaIda;
  }
  if (e.tipoViaje === VIAJE_IDA_Y_VUELTA && e.fechaRegreso !== '') {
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
  if (e.tipoViaje === VIAJE_IDA_Y_VUELTA && e.ida !== null) {
    agregarFiltrosRegreso(salida, e.filtrosRegreso);
  }
  if (e.tipoViaje === VIAJE_IDA_Y_VUELTA && e.vuelta !== null) {
    salida['vuelta'] = String(e.vuelta);
  }
  return salida;
}

/** Los filtros de la lista de ida (hora, precio, clase y duración), para copiarlos al regreso. */
export function filtrosDeLista(c: CriteriosBusqueda): FiltrosRegreso {
  const { horaDesde, horaHasta, precioMinimo, precioMaximo, clase, duracionMaxima } = c;
  return { horaDesde, horaHasta, precioMinimo, precioMaximo, clase, duracionMaxima };
}

/** Criterios sin los filtros (ni el código): ruta y pasajeros tal como estén. */
function sinFiltros(c: CriteriosBusqueda): CriteriosBusqueda {
  return {
    ...CRITERIOS_VACIOS,
    origen: c.origen,
    destino: c.destino,
    pasajeros: c.pasajeros,
  };
}

function codigoDeIda(e: EstadoModoViaje): string {
  if (e.ida === null) {
    throw new Error('Falta el vuelo de ida (`ida`) para esta consulta.');
  }
  return String(e.ida);
}

function codigoDeVuelta(e: EstadoModoViaje): string {
  if (e.vuelta === null) {
    throw new Error('Falta el vuelo de regreso (`vuelta`) para esta consulta.');
  }
  return String(e.vuelta);
}

/** `tipoViaje` y, en ida y vuelta, `fechaRegreso`: lo que marca la consulta como del flujo 1. */
function marcaDeViaje(e: EstadoModoViaje): Record<string, string> {
  return e.tipoViaje === VIAJE_IDA_Y_VUELTA
    ? { tipoViaje: e.tipoViaje, fechaRegreso: e.fechaRegreso }
    : { tipoViaje: e.tipoViaje };
}

/** Lista del día de ida, con filtros, orden y página (`tipoViaje` y, en ida y vuelta, `fechaRegreso`). */
export function consultaLista(e: EstadoModoViaje): Record<string, string> {
  return {
    ...parametrosDeApi(
      { ...criteriosDelModo(e.criterios), fechaDesde: e.fechaIda, fechaHasta: e.fechaIda },
      e.orden,
      e.pagina,
    ),
    ...marcaDeViaje(e),
  };
}

/** Comprobación del vuelo de ida elegido: lo mismo sin filtros ni orden, con su código y `tamano=1`. */
export function consultaIdaElegida(e: EstadoModoViaje): Record<string, string> {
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
    ...marcaDeViaje(e),
    tamano: '1',
  };
}

/**
 * Paso 2 (ida y vuelta): regreso del vuelo de ida el día de regreso, con los filtros del regreso
 * (`r*`, no los de la lista de ida), el orden y la página.
 */
export function consultaRegreso(e: EstadoModoViaje): Record<string, string> {
  return {
    ...parametrosDeApi(
      {
        ...criteriosDelModo(e.criterios),
        ...e.filtrosRegreso,
        origen: '',
        destino: '',
        fechaDesde: e.fechaRegreso,
        fechaHasta: e.fechaRegreso,
      },
      e.orden,
      e.pagina,
    ),
    regresoDe: codigoDeIda(e),
  };
}

/** Comprobación del vuelo de regreso elegido (resumen). */
export function consultaRegresoElegido(e: EstadoModoViaje): Record<string, string> {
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

/** «Modificar búsqueda»: parámetros con que el inicio se abre precargado (los dos tipos). */
export function parametrosInicio(e: EstadoModoViaje): Record<string, string> {
  const salida: Record<string, string> = { viaje: e.tipoViaje };
  if (e.criterios.origen !== '') {
    salida['origen'] = e.criterios.origen;
  }
  if (e.criterios.destino !== '') {
    salida['destino'] = e.criterios.destino;
  }
  if (e.fechaIda !== '') {
    salida['fechaIda'] = e.fechaIda;
  }
  if (e.tipoViaje === VIAJE_IDA_Y_VUELTA && e.fechaRegreso !== '') {
    salida['fechaRegreso'] = e.fechaRegreso;
  }
  if (e.criterios.pasajeros !== 1) {
    salida['pasajeros'] = String(e.criterios.pasajeros);
  }
  return salida;
}

/**
 * «Ver vuelos en otras fechas»: abre el flujo 2 (`/vuelos` sin `viaje`) con el origen, el destino y
 * los pasajeros, sin fechas ni filtros (U15).
 */
export function parametrosOtrasFechas(e: EstadoModoViaje): Record<string, string> {
  return parametrosDeCriterios({
    ...CRITERIOS_VACIOS,
    origen: e.criterios.origen,
    destino: e.criterios.destino,
    pasajeros: e.criterios.pasajeros,
  });
}
