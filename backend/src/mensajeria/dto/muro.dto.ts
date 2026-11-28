/** Respuesta de un administrador a un mensaje (MS5). */
export class RespuestaDto {
  id: string;
  contenido: string;
  /** ISO 8601. */
  fechaHora: string;
  /** Nombres y apellidos de quien respondió (clarificación 9.2). */
  respondidoPor: string;
  /** Solo en la apertura del panel: respuestas que no estaban vistas. */
  nueva: boolean;
}

/** Mensaje del cliente con su respuesta, si la tiene. */
export class MensajeMuroDto {
  id: string;
  contenido: string;
  /** ISO 8601. */
  fechaHora: string;
  estado: 'PENDIENTE' | 'RESPONDIDO';
  respuesta: RespuestaDto | null;
}

/** Muro de un cliente: del más antiguo al más reciente. */
export class MuroDto {
  mensajes: MensajeMuroDto[];
  /** Mensajes PENDIENTES del cliente (tope de 3, MS4). */
  pendientes: number;
}

export class NoVistasDto {
  cantidad: number;
}
