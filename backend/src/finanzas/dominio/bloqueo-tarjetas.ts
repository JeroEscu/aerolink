import { EntityManager } from 'typeorm';

/**
 * Bloqueo de tarjetas (X16, BD-6).
 *
 * REGLA ÚNICA DE BLOQUEO. En una transacción que toca dinero o cupos:
 *  1. primero `DisponibilidadService.bloquearVuelos` (vuelos en orden
 *     ascendente de código) y
 *  2. después `bloquearTarjetas` (tarjetas en orden ascendente de id),
 * una sola vez cada uno y siempre antes de leer saldos o insertar
 * movimientos. Un INSERT en `movimiento_financiero` toma un bloqueo de llave
 * sobre la tarjeta, por eso nunca va antes: dos transacciones con la misma
 * tarjeta podrían interbloquearse. Las features 016 a 019 la reutilizan.
 *
 * Quita repetidos y devuelve el saldo de cada tarjeta hallada (id → dígitos
 * enteros). Una tarjeta que no aparece en el mapa no existe. Con una lista
 * vacía no consulta la base.
 */
export async function bloquearTarjetas(
  manager: EntityManager,
  ids: string[],
): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)].sort();
  if (unicos.length === 0) {
    return new Map();
  }
  const filas: { id_tarjeta: string; saldo: string }[] = await manager.query(
    `SELECT id_tarjeta, trunc(saldo)::text AS saldo
     FROM tarjeta_simulada
     WHERE id_tarjeta = ANY($1::uuid[])
     ORDER BY id_tarjeta FOR UPDATE`,
    [unicos],
  );
  return new Map(filas.map((f) => [f.id_tarjeta, f.saldo]));
}
