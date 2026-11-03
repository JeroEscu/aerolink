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
