import { EntityManager } from 'typeorm';

/** `R` más el número con al menos 6 dígitos; no corta los de más de 6 (V10). */
export function formatearCodigoReserva(numero: number): string {
  return `R${String(numero).padStart(6, '0')}`;
}

/** Toma el siguiente número de `seq_codigo_reserva` y lo formatea. */
export async function siguienteCodigoReserva(
  manager: EntityManager,
): Promise<string> {
  const filas: { n: string }[] = await manager.query(
    `SELECT nextval('seq_codigo_reserva') AS n`,
  );
  return formatearCodigoReserva(Number(filas[0].n));
}
