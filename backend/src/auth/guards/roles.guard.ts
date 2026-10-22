import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CODIGOS_ERROR } from '../../common/errores/codigos-error';
import { ErrorApi } from '../../common/errores/error-api';
import { TipoUsuario } from '../../common/enums/tipo-usuario.enum';
import { ROLES } from '../decoradores/roles.decorator';
import { PeticionAutenticada } from '../usuario-autenticado';

/** Compara el tipo leído de la base (puesto por AutenticacionGuard) con @Roles. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const permitidos = this.reflector.getAllAndOverride<
      TipoUsuario[] | undefined
    >(ROLES, [contexto.getHandler(), contexto.getClass()]);
    if (!permitidos || permitidos.length === 0) {
      return true;
    }
    const usuario = contexto
      .switchToHttp()
      .getRequest<PeticionAutenticada>().usuario;
    if (!usuario || !permitidos.includes(usuario.tipo)) {
      throw new ErrorApi(
        403,
        CODIGOS_ERROR.PROHIBIDO,
        'No tienes permiso para realizar esta acción.',
      );
    }
    return true;
  }
}
