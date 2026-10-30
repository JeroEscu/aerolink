import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { VISIBILIDAD_HORAS } from '../constantes-vuelos';

/**
 * Estado efectivo de un vuelo (V4): un PROGRAMADO cuya salida ya pasó se trata
 * como REALIZADO en toda consulta; los demás conservan su estado guardado.
 */
export function estadoEfectivo(
  vuelo: { estado: EstadoVuelo; salida: Date },
  ahora: Date = new Date(),
): EstadoVuelo {
  if (
    vuelo.estado === EstadoVuelo.PROGRAMADO &&
    vuelo.salida.getTime() <= ahora.getTime()
  ) {
    return EstadoVuelo.REALIZADO;
  }
  return vuelo.estado;
}

const ALIAS_VALIDO = /^[a-z_][a-z0-9_]*$/;

/**
 * Fragmento SQL «efectivamente PROGRAMADO» (V4) con la hora de la base. Sirve en
 * SQL crudo y en `QueryBuilder.andWhere`. El alias lo escribe el programador,
 * nunca el usuario; se valida para que no entre texto arbitrario (SEG-2).
 */
export function efectivamenteProgramado(alias: string): string {
  if (!ALIAS_VALIDO.test(alias)) {
    throw new Error(`Alias SQL no válido: ${alias}`);
  }
  return `(${alias}.estado = '${EstadoVuelo.PROGRAMADO}' AND ${alias}.salida > now())`;
}

/**
 * Fragmento SQL de visibilidad pública (U2): el vuelo se muestra con más de
 * `VISIBILIDAD_HORAS` de anticipación y se oculta a esa hora exacta o menos (1 h nacional, 3 h internacional). Se combina
 * con `efectivamenteProgramado`. El alias lo escribe el programador (SEG-2).
 */
export function visibleSegunU2(alias: string): string {
  if (!ALIAS_VALIDO.test(alias)) {
    throw new Error(`Alias SQL no válido: ${alias}`);
  }
  const nacional = VISIBILIDAD_HORAS[TipoVuelo.NACIONAL];
  const internacional = VISIBILIDAD_HORAS[TipoVuelo.INTERNACIONAL];
  return `(${alias}.salida > now() + (CASE ${alias}.tipo WHEN '${TipoVuelo.NACIONAL}' THEN ${nacional} ELSE ${internacional} END) * interval '1 hour')`;
}

/**
 * Misma regla que `efectivamenteProgramado` + `visibleSegunU2`, en memoria:
 * PROGRAMADO, con la salida a más de `VISIBILIDAD_HORAS` de `ahora`.
 */
export function esVisible(
  vuelo: { estado: EstadoVuelo; tipo: TipoVuelo; salida: Date },
  ahora: Date = new Date(),
): boolean {
  return (
    vuelo.estado === EstadoVuelo.PROGRAMADO &&
    vuelo.salida.getTime() - ahora.getTime() >
      VISIBILIDAD_HORAS[vuelo.tipo] * 3_600_000
  );
}
