/** Respuesta con un mensaje al usuario (recuperar y restablecer). */
export class MensajeDto {
  mensaje: string;
}

/** Respuesta de POST /api/auth/restablecer-contrasena/verificar. */
export class EnlaceValidoDto {
  valido: true;
}
