import { SetMetadata } from '@nestjs/common';

export const PERMITIR_PENDIENTE = 'permitir_pendiente';

/** Deja pasar a un administrador con registro pendiente (CU-07, `yo`). */
export const PermitirPendiente = () => SetMetadata(PERMITIR_PENDIENTE, true);
