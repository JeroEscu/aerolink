import {
  CRITERIOS_VACIOS,
  EstadoViajeAbierto,
  FILTROS_REGRESO_VACIOS,
  FiltrosRegreso,
  PasoModoViaje,
} from '../modelos/busqueda';
import {
  enteroEntre,
  estadoDeUrl,
  parametrosDeApi,
  parametrosDeUrl,
  ParametrosUrl,
} from './criterios-url';

/** Nombre en la URL de cada dato del regreso (`r` + el nombre del criterio de la lista). */
const NOMBRE_R: Record<string, string> = {
  horaDesde: 'rHoraDesde',
  horaHasta: 'rHoraHasta',
  precioMinimo: 'rPrecioMinimo',
  precioMaximo: 'rPrecioMaximo',
  clase: 'rClase',
  duracionMaxima: 'rDuracionMaxima',
  orden: 'rOrden',
  pagina: 'rPagina',
};

/** Filtros del regreso (`rHoraDesde`, `rPrecioMaximo`…) a partir de la URL; lo inválido se descarta. */
export function filtrosRegresoDeUrl(params: ParametrosUrl): FiltrosRegreso {
  const { horaDesde, horaHasta, precioMinimo, precioMaximo, clase, duracionMaxima } = estadoDeUrl({
    get: (nombre) => (NOMBRE_R[nombre] === undefined ? null : params.get(NOMBRE_R[nombre])),
  }).criterios;
  return { horaDesde, horaHasta, precioMinimo, precioMaximo, clase, duracionMaxima };
}

/** Agrega a `salida` los filtros del regreso que estén puestos, con su nombre `r*`. */
export function agregarFiltrosRegreso(salida: Record<string, string>, f: FiltrosRegreso): void {
  if (f.horaDesde !== '') {
    salida[NOMBRE_R['horaDesde']] = f.horaDesde;
  }
  if (f.horaHasta !== '') {
    salida[NOMBRE_R['horaHasta']] = f.horaHasta;
  }
  if (f.precioMinimo !== null) {
    salida[NOMBRE_R['precioMinimo']] = String(f.precioMinimo);
  }
  if (f.precioMaximo !== null) {
    salida[NOMBRE_R['precioMaximo']] = String(f.precioMaximo);
  }
  if (f.clase !== null) {
    salida[NOMBRE_R['clase']] = f.clase;
  }
  if (f.duracionMaxima !== null) {
    salida[NOMBRE_R['duracionMaxima']] = String(f.duracionMaxima);
  }
}

/**
 * Estado del flujo 2 a partir de la URL. Los filtros del regreso se leen con las mismas reglas que
 * los de la lista (lo inválido se descarta). `vuelta` y `soloIda` sin `ida` no cuentan, y con
 * `vuelta`, `soloIda` se ignora. `?regreso=` no se lee (U15).
 */
export function estadoViajeAbierto(params: ParametrosUrl): EstadoViajeAbierto {
  const lista = estadoDeUrl(params);
  const regreso = estadoDeUrl({
    get: (nombre) => (NOMBRE_R[nombre] === undefined ? null : params.get(NOMBRE_R[nombre])),
  });
  const ida = enteroEntre(params.get('ida'), 1, 999_999_999);
  const vuelta = ida === null ? null : enteroEntre(params.get('vuelta'), 1, 999_999_999);
  return {
    criterios: lista.criterios,
    orden: lista.orden,
    pagina: lista.pagina,
    ida,
    filtrosRegreso: ida === null ? { ...FILTROS_REGRESO_VACIOS } : filtrosRegresoDeUrl(params),
    ordenRegreso: ida === null ? 'SALIDA' : regreso.orden,
    paginaRegreso: ida === null ? 1 : regreso.pagina,
    vuelta,
    soloIda: ida !== null && vuelta === null && params.get('soloIda') === '1',
  };
}

/** ¿La URL trae un vuelo de ida elegido (`ida`)? Entonces se pinta `ViajeAbierto`. */
export function hayIdaElegida(params: ParametrosUrl): boolean {
  return enteroEntre(params.get('ida'), 1, 999_999_999) !== null;
}

/**
 * Paso del flujo 2: la lista (sin `ida`); el regreso (con `ida`, sin `vuelta` ni `soloIda`); el
 * resumen (con `vuelta`, o con `soloIda`). Quien no puede elegir (administrador y root) siempre ve
 * la lista.
 */
export function pasoAbierto(e: EstadoViajeAbierto, puedeElegir = true): PasoModoViaje {
  if (!puedeElegir || e.ida === null) {
    return 'LISTA';
  }
  return e.vuelta !== null || e.soloIda ? 'RESUMEN' : 'REGRESO';
}

/** Parámetros de la URL de `/vuelos` para este estado. Sin valores por defecto. */
export function parametrosViajeAbierto(e: EstadoViajeAbierto): Record<string, string> {
  const salida = parametrosDeUrl(e.criterios, e.orden, e.pagina);
  if (e.ida === null) {
    return salida;
  }
  salida['ida'] = String(e.ida);
  agregarFiltrosRegreso(salida, e.filtrosRegreso);
  if (e.ordenRegreso !== 'SALIDA') {
    salida[NOMBRE_R['orden']] = e.ordenRegreso;
  }
  if (e.paginaRegreso > 1) {
    salida[NOMBRE_R['pagina']] = String(e.paginaRegreso);
  }
  if (e.vuelta !== null) {
    salida['vuelta'] = String(e.vuelta);
  } else if (e.soloIda) {
    salida['soloIda'] = '1';
  }
  return salida;
}

/**
 * «Elegir vuelo»: agrega `ida` y copia hora, precio, clase y duración de la lista a los filtros del
 * regreso (sin su orden ni su página). Conserva los criterios, el orden y la página de la lista.
 */
export function conIdaElegida(e: EstadoViajeAbierto, codigo: number): EstadoViajeAbierto {
  const { horaDesde, horaHasta, precioMinimo, precioMaximo, clase, duracionMaxima } = e.criterios;
  return {
    ...e,
    ida: codigo,
    filtrosRegreso: { horaDesde, horaHasta, precioMinimo, precioMaximo, clase, duracionMaxima },
    ordenRegreso: 'SALIDA',
    paginaRegreso: 1,
    vuelta: null,
    soloIda: false,
  };
}

/** «Cambiar ida»: quita `ida`, `r*`, `vuelta` y `soloIda`; la lista conserva sus filtros y su página. */
export function sinIdaElegida(e: EstadoViajeAbierto): EstadoViajeAbierto {
  return {
    ...e,
    ida: null,
    filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
    ordenRegreso: 'SALIDA',
    paginaRegreso: 1,
    vuelta: null,
    soloIda: false,
  };
}

function codigoDeIda(e: EstadoViajeAbierto): string {
  if (e.ida === null) {
    throw new Error('Falta el vuelo de ida (`ida`) para esta consulta.');
  }
  return String(e.ida);
}

function codigoDeVuelta(e: EstadoViajeAbierto): string {
  if (e.vuelta === null) {
    throw new Error('Falta el vuelo de regreso (`vuelta`) para esta consulta.');
  }
  return String(e.vuelta);
}

/** Pasajeros como en la URL: solo si no es 1. */
function soloPasajeros(e: EstadoViajeAbierto): Record<string, string> {
  return e.criterios.pasajeros === 1 ? {} : { pasajeros: String(e.criterios.pasajeros) };
}

/** Comprobación del vuelo de ida elegido: solo `elegido` y los pasajeros (nunca se guarda). */
export function consultaElegido(e: EstadoViajeAbierto): Record<string, string> {
  return { elegido: codigoDeIda(e), ...soloPasajeros(e) };
}

/** Lista de regreso: `regresoDe` sin fechas, los pasajeros, los filtros, el orden y la página del regreso. */
export function consultaRegresoAbierto(e: EstadoViajeAbierto): Record<string, string> {
  return {
    ...parametrosDeApi(
      { ...CRITERIOS_VACIOS, ...e.filtrosRegreso, pasajeros: e.criterios.pasajeros },
      e.ordenRegreso,
      e.paginaRegreso,
    ),
    regresoDe: codigoDeIda(e),
  };
}

/** Comprobación del regreso elegido: `regresoDe`, su código, los pasajeros y `tamano=1`. */
export function consultaRegresoAbiertoElegido(e: EstadoViajeAbierto): Record<string, string> {
  return {
    regresoDe: codigoDeIda(e),
    codigo: codigoDeVuelta(e),
    ...soloPasajeros(e),
    tamano: '1',
  };
}
