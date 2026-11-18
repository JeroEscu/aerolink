import { TipoTarjeta } from '../../common/enums/tipo-tarjeta.enum';

/** Tarjeta de la billetera. Nunca lleva el número completo (W1). */
export class TarjetaDto {
  id: string;
  tipo: TipoTarjeta;
  ultimos4: string;
  titular: string;
  /** `AAAA-MM`. */
  vencimiento: string;
  vencida: boolean;
  /** Dígitos enteros (DAT-3). */
  saldo: string;
}

/** Respuesta de GET /api/billetera. */
export class BilleteraDto {
  menorDeEdad: boolean;
  tarjetas: TarjetaDto[];
}
