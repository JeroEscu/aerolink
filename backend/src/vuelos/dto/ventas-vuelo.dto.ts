/** Respuesta de GET /api/admin/vuelos/:codigo/ventas (HU11-V2). */
export class VentasVueloDto {
  /** Tiquetes de reservas PAGADA. */
  tiquetesPagados: number;
  /** Reservas RESERVADA con vencimiento futuro. */
  reservasSinPagar: number;
  /** Reservas PAGADA con tiquetes sin resolución: las que quedarían pendientes de solución (E6). */
  reservasPagadas: number;
  /** Ya no hay tiempo para elegir (`ahora >= plazo`): se reembolsaría de inmediato (E7). */
  sinVentana: boolean;
}
