import { EnviarMensajeDto } from './enviar-mensaje.dto';

/** Cuerpo de POST /api/admin/mensajes/:id/respuesta: mismas reglas que un mensaje (de 1 a 1000 tras recortar). */
export class ResponderMensajeDto extends EnviarMensajeDto {}
