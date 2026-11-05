/** Respuesta de GET /api/admin/vuelos/:codigo/ventas (HU11-V2). */
export class VentasVueloDto {
  /** Tiquetes de reservas PAGADA. */
  tiquetesPagados: number;
  /** Reservas RESERVADA con vencimiento futuro. */
  reservasSinPagar: number;
}
