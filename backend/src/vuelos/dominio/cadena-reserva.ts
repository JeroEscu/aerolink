/** Saltos máximos que se siguen por `id_reserva_origen` (corta cualquier ciclo). */
const SALTOS_MAXIMOS = 20;

/**
 * SQL de la tarjeta de cada tiquete (V10, caso de apoyo «Reintegrar dinero»): se
 * sigue `reserva.id_reserva_origen` desde la reserva del tiquete hasta la
 * reserva que tiene el movimiento PAGO y se toma la tarjeta de ese PAGO. Una
 * reserva derivada no tiene PAGO propio; la original sí.
 *
 * Único parámetro: `$1` = `uuid[]` de ids de tiquete. Devuelve una fila por
 * tiquete con `id_tiquete`, `id_tarjeta`, `tipo` y `ultimos4` (últimos 4 dígitos del
 * número). Es SQL fijo, sin datos del usuario (SEG-2).
 */
export function tarjetaDeTiquetesSql(): string {
  return `WITH RECURSIVE cadena AS (
      SELECT t.id_tiquete, r.id_reserva, r.id_reserva_origen, 0 AS saltos
      FROM tiquete t
      JOIN reserva r ON r.id_reserva = t.id_reserva
      WHERE t.id_tiquete = ANY($1::uuid[])
      UNION ALL
      SELECT c.id_tiquete, o.id_reserva, o.id_reserva_origen, c.saltos + 1
      FROM cadena c
      JOIN reserva o ON o.id_reserva = c.id_reserva_origen
      WHERE c.saltos < ${SALTOS_MAXIMOS}
        AND NOT EXISTS (
          SELECT 1 FROM movimiento_financiero m
          WHERE m.id_reserva = c.id_reserva AND m.tipo = 'PAGO')
    )
    SELECT c.id_tiquete, tj.id_tarjeta, tj.tipo, right(tj.numero, 4) AS ultimos4
    FROM cadena c
    JOIN movimiento_financiero m ON m.id_reserva = c.id_reserva AND m.tipo = 'PAGO'
    JOIN tarjeta_simulada tj ON tj.id_tarjeta = m.id_tarjeta`;
}
