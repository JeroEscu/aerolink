import { TipoTarjeta } from '../../common/enums/tipo-tarjeta.enum';
import { TipoMovimiento } from '../../common/enums/tipo-movimiento.enum';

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

/** Movimiento de una tarjeta. `reserva` es null en una RECARGA. */
export class MovimientoDto {
  id: string;
  tipo: TipoMovimiento;
  monto: string;
  /** ISO 8601. */
  fecha: string;
  saldoPosterior: string;
  reserva: {
    id: string;
    codigo: string;
    origen: string;
    destino: string;
  } | null;
}

/** Respuesta de POST /api/billetera/tarjetas/:id/recargas. */
export class RecargaDto {
  tarjeta: TarjetaDto;
  movimiento: MovimientoDto;
}

/** Página de movimientos. Una página fuera de rango trae `elementos: []`. */
export class PaginaMovimientosDto {
  elementos: MovimientoDto[];
  total: number;
  pagina: number;
  tamano: number;
}
