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

/** Marca «Marcar como respondido» (MS7): huella de quién y cuándo, sin texto. */
export class MarcadoDto {
  /** Nombres y apellidos de quien marcó (clarificación 9.2). */
  por: string;
  /** ISO 8601. */
  fechaHora: string;
}

/** Mensaje del cliente con su respuesta o su marca; los dos son nulos si está PENDIENTE. */
export class MensajeMuroDto {
  id: string;
  contenido: string;
  /** ISO 8601. */
  fechaHora: string;
  estado: 'PENDIENTE' | 'RESPONDIDO';
  respuesta: RespuestaDto | null;
  /** Excluyente con `respuesta`: el mensaje se marcó sin escribir respuesta (MS7). */
  marcado: MarcadoDto | null;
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
