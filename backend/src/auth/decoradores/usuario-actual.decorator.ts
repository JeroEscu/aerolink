import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import {
  PeticionAutenticada,
  UsuarioAutenticado,
} from '../usuario-autenticado';

/** Entrega al controlador el usuario autenticado de la petición. */
export const UsuarioActual = createParamDecorator(
  (
    _dato: unknown,
    contexto: ExecutionContext,
  ): UsuarioAutenticado | undefined =>
    contexto.switchToHttp().getRequest<PeticionAutenticada>().usuario,
);
