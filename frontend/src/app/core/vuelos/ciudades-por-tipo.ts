import { Ciudad, TipoVuelo } from '../modelos/vuelo';

const PAIS_LOCAL = 'CO';

const esColombiana = (c: Ciudad): boolean => c.codigoPais === PAIS_LOCAL;

/** Ciudades que ofrece la lista de origen: las capitales (nacional) o las habilitadas (internacional). */
export function ciudadesDeOrigen(ciudades: Ciudad[], tipo: TipoVuelo): Ciudad[] {
  return tipo === 'NACIONAL'
    ? ciudades.filter(esColombiana)
    : ciudades.filter((c) => c.habilitadaInternacional);
}

/**
 * Ciudades que ofrece la lista de destino. Nacional: sin el origen. Internacional: solo las
 * habilitadas del otro lado del origen (Colombia o exterior); sin origen, todas las habilitadas.
 */
export function ciudadesDeDestino(
  ciudades: Ciudad[],
  tipo: TipoVuelo,
  idOrigen: string | null,
): Ciudad[] {
  const base = ciudadesDeOrigen(ciudades, tipo);
  if (tipo === 'NACIONAL') {
    return base.filter((c) => c.id !== idOrigen);
  }
  const origen = base.find((c) => c.id === idOrigen);
  return origen === undefined ? base : base.filter((c) => esColombiana(c) !== esColombiana(origen));
}

/** Si el destino elegido sigue en la lista que corresponde al origen y al tipo. */
export function destinoSigueValido(
  ciudades: Ciudad[],
  tipo: TipoVuelo,
  idOrigen: string | null,
  idDestino: string,
): boolean {
  return ciudadesDeDestino(ciudades, tipo, idOrigen).some((c) => c.id === idDestino);
}

/**
 * Destinos que ofrece la búsqueda (sin tipo, regla de V13): desde una colombiana, las otras
 * colombianas y, si el origen está habilitado, las del exterior; desde una del exterior, solo las
 * colombianas habilitadas. Nunca la ciudad de origen. Sin origen, todas las ciudades.
 */
export function destinosDeBusqueda(ciudades: Ciudad[], idOrigen: string | null): Ciudad[] {
  const origen = ciudades.find((c) => c.id === idOrigen);
  if (origen === undefined) {
    return ciudades;
  }
  if (esColombiana(origen)) {
    return ciudades.filter(
      (c) =>
        c.id !== origen.id &&
        (esColombiana(c) || (origen.habilitadaInternacional && c.habilitadaInternacional)),
    );
  }
  return ciudades.filter((c) => esColombiana(c) && c.habilitadaInternacional);
}

/** Si el destino elegido sigue en la lista de `destinosDeBusqueda` para ese origen. */
export function destinoValidoDeBusqueda(
  ciudades: Ciudad[],
  idOrigen: string | null,
  idDestino: string,
): boolean {
  return destinosDeBusqueda(ciudades, idOrigen).some((c) => c.id === idDestino);
}
