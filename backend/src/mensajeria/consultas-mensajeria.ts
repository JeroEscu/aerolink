import { EntityManager } from 'typeorm';
import { MensajeMuroDto } from './dto/muro.dto';
import { nombreCompleto } from './dominio/textos-mensajeria';

/** Fila del muro: el mensaje y, si la tiene, su respuesta con quien respondió. */
export interface FilaMuro {
  id_mensaje: string;
  contenido: string;
  fecha_hora: Date;
  estado: 'PENDIENTE' | 'RESPONDIDO';
  id_respuesta: string | null;
  /** Nulo si la respuesta es una marca sin texto (MS7). */
  contenido_respuesta: string | null;
  fecha_respuesta: Date | null;
  nombres: string | null;
  apellidos: string | null;
}

/**
 * Muro de un cliente (MS1): sus mensajes, del más antiguo al más reciente,
 * cada uno con su respuesta y el nombre de quien respondió. El administrador se
 * lee de `usuario` aunque esté eliminado (borrado lógico, MS5).
 */
export function leerMuro(
  manager: Pick<EntityManager, 'query'>,
  idCliente: string,
): Promise<FilaMuro[]> {
  return manager.query(
    `SELECT m.id_mensaje, m.contenido, m.fecha_hora, m.estado,
            r.id_mensaje AS id_respuesta, r.contenido AS contenido_respuesta,
            r.fecha_hora AS fecha_respuesta, u.nombres, u.apellidos
     FROM mensaje m
     LEFT JOIN mensaje r ON r.id_mensaje_original = m.id_mensaje
     LEFT JOIN usuario u ON u.id_usuario = r.id_administrador
     WHERE m.id_cliente = $1 AND m.id_mensaje_original IS NULL
     ORDER BY m.fecha_hora ASC, m.id_mensaje ASC`,
    [idCliente],
  );
}

/**
 * Convierte una fila del muro al DTO; `nuevas` son los ids de respuestas recién vistas.
 * Una respuesta sin texto es una marca (MS7): sale como `marcado`, nunca como `respuesta`.
 */
export function aMensajeMuro(
  fila: FilaMuro,
  nuevas: ReadonlySet<string> = new Set(),
): MensajeMuroDto {
  const hayAtencion = fila.id_respuesta !== null;
  const esMarca = hayAtencion && fila.contenido_respuesta === null;
  const fechaAtencion = (fila.fecha_respuesta ?? fila.fecha_hora).toISOString();
  const quien = nombreCompleto(fila.nombres, fila.apellidos);
  return {
    id: fila.id_mensaje,
    contenido: fila.contenido,
    fechaHora: fila.fecha_hora.toISOString(),
    estado: fila.estado,
    respuesta:
      hayAtencion && !esMarca
        ? {
            id: fila.id_respuesta as string,
            contenido: fila.contenido_respuesta as string,
            fechaHora: fechaAtencion,
            respondidoPor: quien,
            nueva: nuevas.has(fila.id_respuesta as string),
          }
        : null,
    marcado: esMarca ? { por: quien, fechaHora: fechaAtencion } : null,
  };
}

/** Un mensaje original con su respuesta (misma forma que una fila del muro) y el dueño. */
export async function leerMensajeMuro(
  manager: Pick<EntityManager, 'query'>,
  idMensaje: string,
): Promise<FilaMuro | null> {
  const filas: FilaMuro[] = await manager.query(
    `SELECT m.id_mensaje, m.contenido, m.fecha_hora, m.estado,
            r.id_mensaje AS id_respuesta, r.contenido AS contenido_respuesta,
            r.fecha_hora AS fecha_respuesta, u.nombres, u.apellidos
     FROM mensaje m
     LEFT JOIN mensaje r ON r.id_mensaje_original = m.id_mensaje
     LEFT JOIN usuario u ON u.id_usuario = r.id_administrador
     WHERE m.id_mensaje = $1 AND m.id_mensaje_original IS NULL`,
    [idMensaje],
  );
  return filas[0] ?? null;
}
