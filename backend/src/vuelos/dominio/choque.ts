import { EntityManager } from 'typeorm';
import { CODIGOS_ERROR } from '../../common/errores/codigos-error';
import { ErrorApi } from '../../common/errores/error-api';
import { VENTANA_ENTRE_VUELOS_MINUTOS } from '../constantes-vuelos';
import { horaVuelo } from './hora-vuelo';
import { huboChoque } from './salida';

/** Lo que necesita el choque de una ciudad. */
export interface CiudadChoque {
  id: string;
  nombre: string;
  zonaHoraria: string;
}

interface FilaChoque {
  codigo_vuelo: number;
  salida: Date;
}

/** Mensaje del choque (HU09-V4): código, ruta y salida del vuelo existente. */
export function mensajeChoque(
  codigo: number,
  origen: string,
  destino: string,
  salida: { fecha: string; hora: string; zona: string },
): string {
  return `Ya existe el vuelo ${codigo} de ${origen} a ${destino} con salida el ${salida.fecha} a las ${salida.hora} (${salida.zona}). Entre dos vuelos de la misma ruta debe haber al menos ${VENTANA_ENTRE_VUELOS_MINUTOS} minutos.`;
}

/** Bloqueo de la ruta durante la transacción: serializa programar y editar (V2). */
export async function bloquearRuta(
  manager: EntityManager,
  idOrigen: string,
  idDestino: string,
): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
    `${idOrigen}:${idDestino}`,
  ]);
}

/**
 * Comprueba la ventana de 30 minutos entre vuelos no cancelados de la misma
 * ruta (V2). `excluirCodigo` deja fuera al propio vuelo al editarlo.
 * @throws ErrorApi 409 `CONFLICTO` con el error en `hora`.
 */
export async function verificarChoque(
  manager: EntityManager,
  datos: {
    origen: CiudadChoque;
    destino: CiudadChoque;
    salida: Date;
    excluirCodigo?: number | null;
  },
): Promise<void> {
  const { origen, destino, salida } = datos;
  const cercanos: FilaChoque[] = await manager.query(
    `SELECT codigo_vuelo, salida FROM vuelo
     WHERE id_ciudad_origen = $1 AND id_ciudad_destino = $2
       AND estado <> 'CANCELADO'
       AND ($5::int IS NULL OR codigo_vuelo <> $5::int)
       AND salida BETWEEN $3::timestamptz - make_interval(mins => $4::int)
                      AND $3::timestamptz + make_interval(mins => $4::int)
     ORDER BY salida`,
    [
      origen.id,
      destino.id,
      salida,
      VENTANA_ENTRE_VUELOS_MINUTOS,
      datos.excluirCodigo ?? null,
    ],
  );
  const choque = cercanos.find((f) => huboChoque(new Date(f.salida), salida));
  if (choque) {
    const mensaje = mensajeChoque(
      choque.codigo_vuelo,
      origen.nombre,
      destino.nombre,
      horaVuelo(new Date(choque.salida), origen.zonaHoraria, origen.nombre),
    );
    throw new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, mensaje, [
      { campo: 'hora', mensaje },
    ]);
  }
}
