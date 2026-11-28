import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';

/** Un viajero del check-in: solo el nombre; nunca documento ni correo (CK3). */
export class ViajeroCheckinDto {
  idTiquete: string;
  /** Nombres y apellidos. */
  nombre: string;
  estado: 'ELEGIBLE' | 'HECHO' | 'NO_ELEGIBLE';
  /** Texto del caso no elegible; nulo si es elegible o ya hizo el check-in. */
  motivo: string | null;
  /** «14C» si ya tiene silla. */
  silla: string | null;
  cambioSillaUsado: boolean;
}

export type EstadoResumenCheckin =
  | 'DISPONIBLE'
  | 'NO_HABILITADO'
  | 'CERRADO'
  | 'COMPRA_CANCELADA'
  | 'VUELO_CANCELADO'
  | 'COMPLETO';

/** Respuesta de POST /api/check-in/rapido y GET /api/compras/:id/check-in. */
export class ResumenCheckinDto {
  /** Token de check-in vigente (cabecera `X-Checkin-Token`). */
  token: string;
  modalidad: 'RAPIDO' | 'IDENTIFICADO';
  reserva: { id: string; codigo: string; clase: Clase };
  vuelo: {
    codigo: number;
    tipo: TipoVuelo;
    origen: string;
    destino: string;
    salida: HoraVueloDto;
    llegada: HoraVueloDto;
    duracionMinutos: number;
  };
  estado: EstadoResumenCheckin;
  /** Apertura y cierre de la ventana, en la zona del origen (CK7). */
  apertura: HoraVueloDto;
  cierre: HoraVueloDto;
  viajeros: ViajeroCheckinDto[];
  /** Bloque del cliente para autocompletar; solo en el identificado (RV7). */
  autocompletar: {
    idTiquete: string;
    documento: string;
    correo: string;
  } | null;
}

/** Respuesta de iniciar y confirmar. */
export class AvanceCheckinDto {
  token: string;
  viajeros: ViajeroCheckinDto[];
}
