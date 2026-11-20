import { ClaseVuelo } from '../modelos/vuelo';

/**
 * Clase que viene elegida al abrir el resumen del viaje (X5, clarificación 6 de la 017): la del
 * filtro o la económica; si no alcanza para todos los pasajeros, la otra. Si ninguna alcanza (U11 lo
 * evita), queda la preferida. Copia de `backend/src/reservas/dominio/reglas-reserva.ts`: la prueba
 * usa la misma tabla de casos.
 */
export function claseInicial(
  filtro: ClaseVuelo | null,
  cupos: Record<ClaseVuelo, number>,
  pasajeros: number,
): ClaseVuelo {
  const preferida: ClaseVuelo = filtro ?? 'ECONOMICA';
  const otra: ClaseVuelo = preferida === 'ECONOMICA' ? 'PRIMERA' : 'ECONOMICA';
  if (cupos[preferida] >= pasajeros) {
    return preferida;
  }
  return cupos[otra] >= pasajeros ? otra : preferida;
}
