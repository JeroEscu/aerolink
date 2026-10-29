import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';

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
