import { ErrorSemillaDemo } from './semilla-demo.service';

const BASE = 'seed:demo falló. No se dejó nada a medias en la base de datos.';

/**
 * Mensaje de `seed:demo` para la consola. Un error de la base muestra su código
 * SQLSTATE, la restricción y la tabla (nombres del esquema, nunca valores ni la
 * pila) para que la causa no quede oculta.
 */
export function describirError(error: unknown): string {
  if (error instanceof ErrorSemillaDemo) return error.message;
  const origen = (error as { driverError?: unknown } | null)?.driverError;
  const e = (origen ?? error) as {
    code?: unknown;
    constraint?: unknown;
    table?: unknown;
  } | null;
  const partes = [
    typeof e?.code === 'string' ? `código ${e.code}` : null,
    typeof e?.constraint === 'string' ? `restricción ${e.constraint}` : null,
    typeof e?.table === 'string' ? `tabla ${e.table}` : null,
  ].filter((x): x is string => x !== null);
  return partes.length ? `${BASE} Causa: ${partes.join(', ')}.` : BASE;
}
