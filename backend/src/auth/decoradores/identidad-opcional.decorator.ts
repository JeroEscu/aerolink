import { SetMetadata } from '@nestjs/common';

export const IDENTIDAD_OPCIONAL = 'identidad_opcional';

/**
 * En una ruta `@Publico()`, intenta identificar a quien llama: si trae un token
 * válido de una cuenta ACTIVO, la petición lleva `usuario`. Si no, sigue como
 * visitante, sin responder 401 ni 403.
 */
export const IdentidadOpcional = () => SetMetadata(IDENTIDAD_OPCIONAL, true);
