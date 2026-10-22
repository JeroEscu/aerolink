import { SetMetadata } from '@nestjs/common';
import { TipoUsuario } from '../../common/enums/tipo-usuario.enum';

export const ROLES = 'roles';

/** Restringe la ruta a ciertos tipos de usuario (se compara con el tipo guardado en la base). */
export const Roles = (...tipos: TipoUsuario[]) => SetMetadata(ROLES, tipos);
