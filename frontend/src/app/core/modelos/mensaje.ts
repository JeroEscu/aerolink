/** Tipos de la API de mensajería (HU-28). El contrato está en `specs/024-mensajeria/plan.md` §4. */

export type EstadoMensaje = 'PENDIENTE' | 'RESPONDIDO';

export interface RespuestaMensaje {
  id: string;
  contenido: string;
  /** ISO 8601 */
  fechaHora: string;
  /** Nombres y apellidos del administrador que respondió */
  respondidoPor: string;
  /** Respuesta que no estaba vista al abrir el panel */
  nueva: boolean;
}

/** Un administrador atendió el mensaje sin escribir respuesta (excluyente con `respuesta`). */
export interface MarcaMensaje {
  /** Nombres y apellidos del administrador */
  por: string;
  /** ISO 8601 */
  fechaHora: string;
}

export interface MensajeMuro {
  id: string;
  contenido: string;
  /** ISO 8601 */
  fechaHora: string;
  estado: EstadoMensaje;
  respuesta: RespuestaMensaje | null;
  /** Marca de «respondido» sin texto; nunca trae `nueva`. Ausente se lee como null. */
  marcado?: MarcaMensaje | null;
}

/** Muro de un cliente: del más antiguo al más reciente. */
export interface Muro {
  mensajes: MensajeMuro[];
  pendientes: number;
}

export interface CantidadMensajes {
  cantidad: number;
}

/** Cliente dueño de un mensaje, como lo ve el administrador. */
export interface ClienteMensaje {
  /** Nombres y apellidos */
  nombre: string;
  usuario: string;
}

/** Fila de la bandeja del administrador (`GET /api/admin/mensajes`). */
export interface FilaBandeja {
  id: string;
  cliente: ClienteMensaje;
  /** ISO 8601 */
  fechaHora: string;
  /** Inicio del texto (hasta unos 120 caracteres): los puntos suspensivos los pone el frontend */
  extracto: string;
  estado: EstadoMensaje;
  /** Quien respondió o marcó; null si está PENDIENTE */
  respondidoPor: string | null;
  /** true si el mensaje se marcó como respondido sin escribir respuesta */
  sinRespuesta?: boolean;
}

export interface PaginaBandeja {
  elementos: FilaBandeja[];
  total: number;
  pagina: number;
  tamano: number;
}

/** `GET /api/admin/mensajes/:id`: el mensaje y el muro completo de su cliente. */
export interface MensajeAbierto {
  mensaje: MensajeMuro;
  cliente: ClienteMensaje;
  muro: MensajeMuro[];
}
