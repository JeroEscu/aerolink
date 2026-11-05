import { efectivamenteProgramado } from './estado-efectivo';

const ALIAS_VALIDO = /^[a-z_][a-z0-9_]*$/;
const COSTO_VALIDO =
  /^(?:[a-z_][a-z0-9_]*\.costo_(?:economica|primera)|\$\d+::numeric)$/;
/** Porcentaje: número entero escrito por el programador, un parámetro o una columna. */
const PORCENTAJE_VALIDO = /^(?:\$\d+(?:::int|::smallint)?|[a-z_][a-z0-9_.]*)$/;

/** Lo que arma `porcentajeVigenteSql`, para poder pasarlo como porcentaje. */
const PORCENTAJE_VIGENTE =
  /^\(SELECT max\(p\.porcentaje_descuento\) FROM promocion p WHERE p\.codigo_vuelo = ([a-z_][a-z0-9_]*)\.codigo_vuelo AND p\.activa AND \(\1\.estado = 'PROGRAMADO' AND \1\.salida > now\(\)\)\)$/;

function validarAlias(alias: string): void {
  if (!ALIAS_VALIDO.test(alias)) {
    throw new Error(`Alias SQL no válido: ${alias}`);
  }
}

/**
 * Único lugar del precio con promoción (`Vuelo.obtenerPrecio`, P1, P2, P3).
 * Vive en SQL para que la búsqueda (010) filtre y ordene por precio final en la
 * misma consulta. Los argumentos los escribe el programador, nunca el usuario;
 * se validan para que no entre texto arbitrario (SEG-2).
 */

/**
 * Fragmento SQL del porcentaje vigente de un vuelo: la mayor promoción activa,
 * sin acumular (P1), solo mientras el vuelo está efectivamente PROGRAMADO (P2,
 * V4). Es `NULL` si no hay ninguna. `alias` es el de la tabla `vuelo`.
 */
export function porcentajeVigenteSql(alias: string): string {
  validarAlias(alias);
  return `(SELECT max(p.porcentaje_descuento) FROM promocion p WHERE p.codigo_vuelo = ${alias}.codigo_vuelo AND p.activa AND ${efectivamenteProgramado(alias)})`;
}

/**
 * Fragmento SQL del precio final en pesos enteros: `costo * (100 - %) / 100`
 * en `numeric` exacto (DAT-3), redondeado al peso con .5 hacia arriba (P3).
 * `costo` solo acepta `<alias>.costo_economica`, `<alias>.costo_primera` o un
 * parámetro `$n::numeric`. `porcentaje` es un fragmento (por ejemplo, el de
 * `porcentajeVigenteSql`), un parámetro o una columna; `NULL` equivale a 0.
 */
export function precioFinalSql(costo: string, porcentaje: string): string {
  if (!COSTO_VALIDO.test(costo)) {
    throw new Error(`Costo SQL no válido: ${costo}`);
  }
  if (
    !PORCENTAJE_VALIDO.test(porcentaje) &&
    !PORCENTAJE_VIGENTE.test(porcentaje)
  ) {
    throw new Error(`Porcentaje SQL no válido: ${porcentaje}`);
  }
  return `round(${costo} * (100 - COALESCE(${porcentaje}, 0)) / 100)`;
}

/**
 * Columnas `promocion`, `precio_economica` y `precio_primera` de un vuelo, listas
 * para un `SELECT`. Los precios llegan como texto de dígitos enteros.
 */
export function precioVueloSql(alias: string): string {
  validarAlias(alias);
  const porcentaje = porcentajeVigenteSql(alias);
  return `${porcentaje} AS promocion,
       ${precioFinalSql(`${alias}.costo_economica`, porcentaje)} AS precio_economica,
       ${precioFinalSql(`${alias}.costo_primera`, porcentaje)} AS precio_primera`;
}
