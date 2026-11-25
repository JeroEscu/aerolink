import { BuscarVuelosDto } from '../dto/buscar-vuelos.dto';

/** Criterios guardados en `busqueda.criterios`: mismas claves que la API (plan §3). */
export type CriteriosGuardados = Record<string, string | number>;

/** Pasajeros por defecto; con este valor no cuenta como criterio (B4). */
const PASAJEROS_POR_DEFECTO = 1;

/**
 * Criterios de la búsqueda que difieren de los valores por defecto, para
 * guardarlos (U6). Nunca incluye `orden`, `pagina` ni `tamano`. Las claves van
 * siempre en el mismo orden. Devuelve `null` si no queda ninguno.
 *
 * Flujo 1 (U12, U15): con `tipoViaje` (solo ida o ida y vuelta) solo entran los
 * campos del formulario, así los filtros, el código, el orden y la página dan
 * los mismos criterios y no generan otra fila (U6). `regresoDe` (lista de
 * regreso) y `elegido` (comprobación del vuelo elegido del flujo 2) nunca se
 * guardan.
 */
export function criteriosParaGuardar(
  dto: BuscarVuelosDto,
): CriteriosGuardados | null {
  if (dto.regresoDe !== undefined || dto.elegido !== undefined) {
    return null;
  }
  const pasajeros =
    dto.pasajeros === PASAJEROS_POR_DEFECTO ? undefined : dto.pasajeros;
  const candidatos: [string, string | number | undefined][] = dto.tipoViaje
    ? [
        ['origen', dto.origen],
        ['destino', dto.destino],
        ['fechaDesde', dto.fechaDesde],
        ['fechaHasta', dto.fechaHasta],
        ['pasajeros', pasajeros],
        ['tipoViaje', dto.tipoViaje],
        ['fechaRegreso', dto.fechaRegreso],
      ]
    : [
        ['origen', dto.origen],
        ['destino', dto.destino],
        ['fechaDesde', dto.fechaDesde],
        ['fechaHasta', dto.fechaHasta],
        ['horaDesde', dto.horaDesde],
        ['horaHasta', dto.horaHasta],
        ['precioMinimo', dto.precioMinimo],
        ['precioMaximo', dto.precioMaximo],
        ['clase', dto.clase],
        ['tipo', dto.tipo],
        ['duracionMaxima', dto.duracionMaxima],
        ['pasajeros', pasajeros],
        ['codigo', dto.codigo],
      ];
  const criterios: CriteriosGuardados = {};
  for (const [clave, valor] of candidatos) {
    if (valor !== undefined && valor !== null) {
      criterios[clave] = valor;
    }
  }
  return Object.keys(criterios).length === 0 ? null : criterios;
}
