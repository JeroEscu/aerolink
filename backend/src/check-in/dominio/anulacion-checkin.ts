import { EntityManager } from 'typeorm';

/**
 * Anula el check-in de las compras indicadas y libera sus sillas (CK10, CK11,
 * plan §5.4). Se llama con el vuelo y las reservas ya bloqueados y antes de
 * bloquear las tarjetas (BD-6: vuelos, reservas, sillas, tarjetas):
 *
 * 1. Bloquea las sillas asignadas a los tiquetes, en orden ascendente de id.
 * 2. Pasa a ANULADO cada `CHECKIN` CONFIRMADO, con `fecha_anulacion = now()` (el
 *    mismo `now()` de la transacción, para no alterar la guardiana de la 019 y la
 *    020).
 * 3. Devuelve las sillas a DISPONIBLE y deja `tiquete.id_silla` en nulo, con o
 *    sin check-in confirmado (una silla asignada y sin confirmar también se libera).
 *
 * @returns Los `id_tiquete` cuyo check-in se anuló, para la línea «Tu pasabordo
 *   quedó anulado» de los correos. Sin reservas no toca la base.
 */
export async function anularCheckinYLiberarSillas(
  manager: EntityManager,
  idsReserva: string[],
): Promise<string[]> {
  const reservas = [...new Set(idsReserva)];
  if (reservas.length === 0) {
    return [];
  }
  const sillas: { id_silla: string }[] = await manager.query(
    `SELECT s.id_silla
     FROM tiquete t
     JOIN silla s ON s.id_silla = t.id_silla
     WHERE t.id_reserva = ANY($1::uuid[])
     ORDER BY s.id_silla
     FOR UPDATE OF s`,
    [reservas],
  );
  // Con TypeORM 1.1, un UPDATE … RETURNING devuelve [filas, cantidad].
  const [anulados]: [{ id_tiquete: string }[], number] = (await manager.query(
    `UPDATE checkin
     SET estado = 'ANULADO', fecha_anulacion = now()
     WHERE estado = 'CONFIRMADO'
       AND id_tiquete IN (
         SELECT id_tiquete FROM tiquete WHERE id_reserva = ANY($1::uuid[]))
     RETURNING id_tiquete`,
    [reservas],
  )) ?? [[], 0];
  if (sillas.length > 0) {
    await manager.query(
      `UPDATE silla SET estado = 'DISPONIBLE' WHERE id_silla = ANY($1::uuid[])`,
      [sillas.map((s) => s.id_silla)],
    );
    await manager.query(
      `UPDATE tiquete SET id_silla = NULL
       WHERE id_reserva = ANY($1::uuid[]) AND id_silla IS NOT NULL`,
      [reservas],
    );
  }
  return (anulados ?? []).map((a) => a.id_tiquete);
}
