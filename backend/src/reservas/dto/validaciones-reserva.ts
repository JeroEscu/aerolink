import { MAX_PASAJEROS } from '../../vuelos/constantes-vuelos';

/** Máximo de vuelos de una reserva: ida y regreso (J2). */
export const MAX_VUELOS_RESERVA = 2;

export const MENSAJE_PASAJEROS = `Elige de 1 a ${MAX_PASAJEROS} pasajeros.`;
export const MENSAJE_VUELOS =
  'Envía uno o dos vuelos distintos (ida y regreso).';
export const MENSAJE_CODIGO_VUELO = 'El código del vuelo no es válido.';
export const MENSAJE_CLASE = 'Elige la clase: económica o primera.';
export const MENSAJE_PRECIO = 'El precio del tiquete no es válido.';
export const MENSAJE_VIAJEROS = `Registra de 1 a ${MAX_PASAJEROS} viajeros.`;

export const esCodigoVuelo = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2147483647;

export const esPasajeros = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_PASAJEROS;

/** Dígitos enteros de hasta 12 cifras, como el dinero de la API (DAT-3). */
export const esPrecioEnDigitos = (v: unknown): boolean =>
  typeof v === 'string' && /^[0-9]{1,12}$/.test(v);

/** Lista de uno o dos elementos cuyo código de vuelo no se repite. */
export const esListaDeVuelos =
  (codigoDe: (e: unknown) => unknown) =>
  (v: unknown): boolean => {
    if (!Array.isArray(v) || v.length < 1 || v.length > MAX_VUELOS_RESERVA) {
      return false;
    }
    const codigos = (v as unknown[]).map(codigoDe);
    return new Set(codigos).size === codigos.length;
  };

export const esListaDeViajeros = (v: unknown): boolean =>
  Array.isArray(v) && v.length >= 1 && v.length <= MAX_PASAJEROS;
