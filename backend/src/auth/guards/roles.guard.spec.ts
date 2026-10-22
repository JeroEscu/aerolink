import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../../common/enums/tipo-usuario.enum';
import { ErrorApi } from '../../common/errores/error-api';
import { UsuarioAutenticado } from '../usuario-autenticado';
import { RolesGuard } from './roles.guard';

function contexto(usuario?: UsuarioAutenticado): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ usuario }) }),
  } as unknown as ExecutionContext;
}

function usuario(tipo: TipoUsuario): UsuarioAutenticado {
  return { id: 'x', tipo, estado: EstadoUsuario.ACTIVO };
}

function guard(permitidos?: TipoUsuario[]) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(permitidos),
  } as unknown as Reflector;
  return new RolesGuard(reflector);
}

describe('RolesGuard', () => {
  it('sin @Roles deja pasar', () => {
    expect(
      guard(undefined).canActivate(contexto(usuario(TipoUsuario.CLIENTE))),
    ).toBe(true);
  });

  it('deja pasar al tipo permitido', () => {
    expect(
      guard([TipoUsuario.ROOT]).canActivate(
        contexto(usuario(TipoUsuario.ROOT)),
      ),
    ).toBe(true);
  });

  it('rechaza con 403 PROHIBIDO a otro tipo', () => {
    try {
      guard([TipoUsuario.ROOT]).canActivate(
        contexto(usuario(TipoUsuario.CLIENTE)),
      );
      fail('debía lanzar');
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorApi);
      expect(e).toMatchObject({ estadoHttp: 403, codigo: 'PROHIBIDO' });
    }
  });

  it('rechaza si no hay usuario autenticado', () => {
    expect(() => guard([TipoUsuario.ROOT]).canActivate(contexto())).toThrow(
      ErrorApi,
    );
  });
});
