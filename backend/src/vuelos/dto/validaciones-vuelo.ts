import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';

/** Reglas de formato compartidas por los DTO de vuelos. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MENSAJE_ID_CIUDAD = 'Elige una ciudad válida.';
export const MENSAJE_FECHA =
  'La fecha debe ser válida, con formato AAAA-MM-DD.';
export const MENSAJE_HORA = 'La hora debe ser válida, con formato HH:mm.';

export const MENSAJE_CODIGO_VUELO =
  'El código del vuelo debe ser un número entero positivo.';

/** Los parámetros de la URL llegan como texto: se convierten a número antes de validar. */
export const aNumero = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && /^\d{1,15}$/.test(value) ? Number(value) : value;

export const entreEnteros =
  (minimo: number, maximo: number) =>
  (valor: unknown): boolean =>
    typeof valor === 'number' &&
    Number.isInteger(valor) &&
    valor >= minimo &&
    valor <= maximo;

export const MENSAJE_TIPO = 'Elige el tipo de vuelo: nacional o internacional.';

export const esTipoVuelo = (valor: unknown): boolean =>
  valor === TipoVuelo.NACIONAL || valor === TipoVuelo.INTERNACIONAL;

export const esIdCiudad = (valor: unknown): boolean =>
  typeof valor === 'string' && UUID.test(valor);

/** Fecha real `AAAA-MM-DD` (rechaza 2026-02-30). */
export function esFechaIso(valor: unknown): boolean {
  if (typeof valor !== 'string') {
    return false;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) {
    return false;
  }
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    f.getUTCFullYear() === anio &&
    f.getUTCMonth() === mes - 1 &&
    f.getUTCDate() === dia
  );
}

export const esHoraHHmm = (valor: unknown): boolean =>
  typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);

export const MENSAJE_VERSION = 'La versión del vuelo no es válida.';

/** Entero positivo en texto (la `version` del vuelo). */
export const esVersion = (valor: unknown): boolean =>
  typeof valor === 'string' && /^[1-9]\d{0,8}$/.test(valor);

/** Costo: entero de 1 a 99.999.999, sin separadores (DAT-3). */
export const esCostoVuelo = (valor: unknown): boolean =>
  typeof valor === 'string' && /^[1-9]\d{0,7}$/.test(valor);
