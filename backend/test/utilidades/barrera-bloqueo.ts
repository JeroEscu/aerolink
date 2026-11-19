import { DataSource } from 'typeorm';

/**
 * Barrera para las pruebas de concurrencia (lección m3 de la 015): fuerza que
 * dos transacciones queden esperando la misma fila antes de seguir, en lugar
 * de confiar en que se crucen por suerte.
 *
 * Uso:
 *  1. `bloquearFila` toma `SELECT … FOR UPDATE` sobre la fila disputada.
 *  2. La prueba lanza las dos peticiones sin esperarlas.
 *  3. `esperarBloqueados(ds, 2)` espera a ver las dos sesiones en espera.
 *  4. `soltar()` libera la fila y la prueba espera las dos respuestas.
 */
export interface Barrera {
  /** Hace COMMIT y libera la conexión. */
  soltar: () => Promise<void>;
}

export async function bloquearFila(
  ds: DataSource,
  sql: string,
  parametros: unknown[] = [],
): Promise<Barrera> {
  if (!/FOR (NO KEY )?UPDATE/i.test(sql)) {
    throw new Error(
      'La sentencia de la barrera debe terminar en FOR UPDATE o FOR NO KEY UPDATE.',
    );
  }
  const runner = ds.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  let liberada = false;
  try {
    const filas = (await runner.query(sql, parametros)) as unknown[];
    if (filas.length === 0) {
      throw new Error('La barrera no encontró la fila que debía bloquear.');
    }
  } catch (error) {
    await runner.rollbackTransaction();
    await runner.release();
    throw error;
  }
  return {
    soltar: async () => {
      if (liberada) {
        return;
      }
      liberada = true;
      await runner.commitTransaction();
      await runner.release();
    },
  };
}

/**
 * Espera hasta ver `n` sesiones de la base de pruebas esperando un bloqueo de
 * fila (`wait_event_type = 'Lock'`). Si no llegan en `plazoMs`, falla con un
 * mensaje claro en lugar de seguir sin que las transacciones se crucen.
 */
export async function esperarBloqueados(
  ds: DataSource,
  n: number,
  plazoMs = 10_000,
): Promise<void> {
  const limite = Date.now() + plazoMs;
  let vistas = 0;
  while (Date.now() < limite) {
    const filas: { total: string }[] = await ds.query(
      `SELECT count(*)::text AS total
       FROM pg_stat_activity
       WHERE datname = current_database()
         AND pid <> pg_backend_pid()
         AND wait_event_type = 'Lock'`,
    );
    vistas = Number(filas[0].total);
    if (vistas >= n) {
      return;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(
    `La barrera esperaba ${n} sesiones bloqueadas y vio ${vistas} tras ${plazoMs} ms.`,
  );
}
