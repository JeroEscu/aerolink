import { CotizarReservaDto } from './cotizar-reserva.dto';

/**
 * Cuerpo de POST /api/carrito/items (C1): los pasajeros y uno o dos vuelos
 * distintos con su clase (`[0]` es la ida y `[1]`, el regreso). Tiene la misma
 * forma que la cotización de la 017.
 */
export class AgregarCarritoDto extends CotizarReservaDto {}
