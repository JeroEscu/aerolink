import { ClaseVuelo, HoraVuelo, TipoVuelo } from '../modelos/vuelo';

/** Contrato de `/api/check-in` (plan 022 §6). Nunca trae documentos ni correos de los viajeros. */

export type EstadoViajeroCheckin = 'ELEGIBLE' | 'HECHO' | 'NO_ELEGIBLE';

export interface ViajeroCheckin {
  idTiquete: string;
  /** Nombres y apellidos */
  nombre: string;
  estado: EstadoViajeroCheckin;
  /** Texto del caso no elegible; nulo si es elegible o ya hizo el check-in */
  motivo: string | null;
  /** «14C» si ya la tiene */
  silla: string | null;
  cambioSillaUsado: boolean;
}

export type ModalidadCheckin = 'RAPIDO' | 'IDENTIFICADO';

export type EstadoResumenCheckin =
  'DISPONIBLE' | 'NO_HABILITADO' | 'CERRADO' | 'COMPRA_CANCELADA' | 'VUELO_CANCELADO' | 'COMPLETO';

export interface ResumenCheckin {
  /** Token de check-in vigente: va en la cabecera `X-Checkin-Token` */
  token: string;
  modalidad: ModalidadCheckin;
  reserva: { id: string; codigo: string; clase: ClaseVuelo };
  vuelo: {
    codigo: number;
    tipo: TipoVuelo;
    origen: string;
    destino: string;
    salida: HoraVuelo;
    llegada: HoraVuelo;
    duracionMinutos: number;
  };
  estado: EstadoResumenCheckin;
  /** Apertura y cierre de la ventana, en la zona del origen */
  apertura: HoraVuelo;
  cierre: HoraVuelo;
  viajeros: ViajeroCheckin[];
  /** Bloque del cliente para autocompletar; solo en el identificado */
  autocompletar: { idTiquete: string; documento: string; correo: string } | null;
}

/** Respuesta de iniciar y confirmar: el token vigente y todos los viajeros de la compra. */
export interface AvanceCheckin {
  token: string;
  viajeros: ViajeroCheckin[];
}

export interface PedidoBuscarReserva {
  codigoReserva: string;
  documento: string;
}

export interface BloqueCheckin {
  idTiquete: string;
  documento: string;
  correo: string;
}

export type EstadoSillaMapa = 'DISPONIBLE' | 'OCUPADA' | 'TUYA' | 'NO_DISPONIBLE';

export type ElementoMapa =
  | { tipo: 'SILLA'; etiqueta: string; estado: EstadoSillaMapa }
  | { tipo: 'HUECO' }
  | { tipo: 'PASILLO' };

export interface MapaSillas {
  tipoVuelo: TipoVuelo;
  clase: ClaseVuelo;
  sillaActual: string;
  cambioSillaUsado: boolean;
  filas: { fila: number; elementos: ElementoMapa[] }[];
}

export interface CambioSilla {
  token: string;
  viajero: ViajeroCheckin;
}

/** Cabecera con el token de check-in (nunca `Authorization`). */
export const CABECERA_TOKEN_CHECKIN = 'X-Checkin-Token';
