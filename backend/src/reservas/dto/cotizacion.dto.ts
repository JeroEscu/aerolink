import { Clase } from '../../common/enums/clase.enum';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';

/** Datos del vuelo que necesitan las pantallas de reserva. */
export class VueloReservaDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  llegada: HoraVueloDto;
  duracionMinutos: number;
}

/** Un vuelo cotizado con su clase, precio con promoción y vencimiento estimado. */
export class VueloCotizadoSalidaDto extends VueloReservaDto {
  clase: Clase;
  /** Dígitos enteros (DAT-3). */
  precioTiquete: string;
  porcentajeDescuento: number;
  /** Precio por tiquete × pasajeros, dígitos enteros. */
  subtotal: string;
  /** ISO 8601: cuándo vencería la reserva si se creara ahora (J6). */
  vencimientoEstimado: string;
}

/** Respuesta de POST /api/reservas/cotizacion. */
export class CotizacionDto {
  vuelos: VueloCotizadoSalidaDto[];
  /** Dígitos enteros (DAT-3). */
  total: string;
}
