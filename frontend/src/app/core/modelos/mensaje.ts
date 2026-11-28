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

export interface MensajeMuro {
  id: string;
  contenido: string;
  /** ISO 8601 */
  fechaHora: string;
  estado: EstadoMensaje;
  respuesta: RespuestaMensaje | null;
}

/** Muro de un cliente: del más antiguo al más reciente. */
export interface Muro {
  mensajes: MensajeMuro[];
  pendientes: number;
}

export interface CantidadMensajes {
  cantidad: number;
}
