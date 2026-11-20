import { Clase } from '../../common/enums/clase.enum';
import { VueloReservaDto, VueloCotizadoSalidaDto } from './cotizacion.dto';

/** Precio y cupos de una clase de un ítem del carrito, con la promoción vigente. */
export class PrecioClaseItemDto {
  /** Dígitos enteros (DAT-3): costo sin promoción. */
  costo: string;
  /** Dígitos enteros (DAT-3): precio final por tiquete. */
  precio: string;
  porcentajeDescuento: number;
  cupos: number;
}

/** Por qué un ítem no se puede seleccionar (N8). */
export class MarcaItemDto {
  motivo: 'CUPO_INSUFICIENTE' | 'LIMITE_TIQUETES';
  mensaje: string;
}

export class ItemCarritoDto {
  id: string;
  vuelo: VueloReservaDto;
  clase: Clase;
  pasajeros: number;
  precios: Record<Clase, PrecioClaseItemDto>;
  /** Dígitos enteros (DAT-3): precio de su clase × pasajeros. */
  subtotal: string;
  marca: MarcaItemDto | null;
}

/** Un ítem que se quitó del carrito porque su vuelo ya no está a la venta (V11). */
export class ItemRetiradoDto {
  codigoVuelo: number;
  origen: string;
  destino: string;
  motivo: 'CANCELADO' | 'REALIZADO' | 'VENTA_CERRADA';
  mensaje: string;
}

/** Respuesta de GET /api/carrito. */
export class CarritoDto {
  items: ItemCarritoDto[];
  retirados: ItemRetiradoDto[];
}

/** Respuesta de POST /api/carrito/items y GET /api/carrito/cantidad. */
export class CantidadCarritoDto {
  cantidad: number;
}

/** Un vuelo de la continuación: la cotización de la 017 con el ítem y sus pasajeros. */
export class VueloContinuacionDto extends VueloCotizadoSalidaDto {
  idItem: string;
  pasajeros: number;
}

/** Respuesta de POST /api/carrito/continuacion. */
export class ContinuacionCarritoDto {
  vuelos: VueloContinuacionDto[];
  /** Dígitos enteros (DAT-3). */
  total: string;
}
