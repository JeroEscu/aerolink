import { MensajeMuroDto } from './muro.dto';

export class ClienteMensajeDto {
  /** Nombres y apellidos. */
  nombre: string;
  usuario: string;
}

export class FilaBandejaDto {
  id: string;
  cliente: ClienteMensajeDto;
  /** ISO 8601. */
  fechaHora: string;
  /** Inicio del texto (hasta 120 caracteres); los puntos suspensivos los pone el frontend. */
  extracto: string;
  estado: 'PENDIENTE' | 'RESPONDIDO';
  /** Nombres y apellidos de quien respondió o marcó; `null` si está PENDIENTE. */
  respondidoPor: string | null;
  /** `true` si se marcó como respondido sin respuesta escrita (MS7). */
  sinRespuesta: boolean;
}

/** Página de la bandeja. Una página fuera de rango trae `elementos: []`. */
export class PaginaBandejaDto {
  elementos: FilaBandejaDto[];
  total: number;
  pagina: number;
  tamano: number;
}

export class PendientesDto {
  cantidad: number;
}

/** Mensaje abierto por el administrador: el mensaje y el muro completo de su cliente. */
export class MensajeAbiertoDto {
  mensaje: MensajeMuroDto;
  cliente: ClienteMensajeDto;
  muro: MensajeMuroDto[];
}
