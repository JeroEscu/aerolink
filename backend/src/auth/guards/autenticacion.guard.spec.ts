import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../../common/enums/tipo-usuario.enum';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { PeticionAutenticada } from '../usuario-autenticado';
import { AutenticacionGuard } from './autenticacion.guard';

const ID = '11111111-1111-4111-8111-111111111111';

function preparar(opciones: {
  publico?: boolean;
  pendientePermitido?: boolean;
  usuario?: Partial<Usuario> | null;
  verificar?: () => Promise<unknown>;
  autorizacion?: string;
}) {
  const peticion: PeticionAutenticada = {
    headers: { authorization: opciones.autorizacion ?? 'Bearer token' },
  };
  const contexto = {
    getHandler: () => 'h',
    getClass: () => 'c',
    switchToHttp: () => ({ getRequest: () => peticion }),
  } as unknown as ExecutionContext;
  const reflector = {
    getAllAndOverride: jest.fn((clave: string) =>
      clave === 'es_publico' ? opciones.publico : opciones.pendientePermitido,
    ),
  } as unknown as Reflector;
  const jwt = {
    verifyAsync: jest.fn(
      opciones.verificar ?? (() => Promise.resolve({ sub: ID })),
    ),
  } as unknown as JwtService;
  const repo = {
    findOne: jest.fn().mockResolvedValue(opciones.usuario ?? null),
  };
  const guard = new AutenticacionGuard(
    reflector,
    jwt,
    repo as unknown as Repository<Usuario>,
  );
  return { guard, contexto, peticion, repo };
}

const activo: Partial<Usuario> = {
  idUsuario: ID,
  tipo: TipoUsuario.CLIENTE,
  estado: EstadoUsuario.ACTIVO,
  eliminado: false,
};

describe('AutenticacionGuard', () => {
  it('una ruta pública pasa sin consultar nada', async () => {
    const { guard, contexto, repo } = preparar({ publico: true });
    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(repo.findOne).not.toHaveBeenCalled();
  });

  it('deja el usuario leído de la base en la petición', async () => {
    const { guard, contexto, peticion } = preparar({ usuario: activo });
    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(peticion.usuario).toEqual({
      id: ID,
      tipo: TipoUsuario.CLIENTE,
      estado: EstadoUsuario.ACTIVO,
    });
  });

  it('sin cabecera responde NO_AUTENTICADO', async () => {
    const { guard, contexto } = preparar({ autorizacion: '' });
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({
      estadoHttp: 401,
      codigo: 'NO_AUTENTICADO',
    });
  });

  it('un token que no verifica responde NO_AUTENTICADO', async () => {
    const { guard, contexto } = preparar({
      verificar: () => Promise.reject(new Error('firma')),
    });
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({
      codigo: 'NO_AUTENTICADO',
    });
  });

  it.each([
    ['inexistente', null],
    ['eliminada', { ...activo, eliminado: true }],
    ['bloqueada', { ...activo, estado: EstadoUsuario.BLOQUEADO }],
    ['desactivada', { ...activo, estado: EstadoUsuario.DESACTIVADO }],
  ])('cuenta %s responde CUENTA_NO_DISPONIBLE', async (_n, usuario) => {
    const { guard, contexto } = preparar({ usuario });
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({
      estadoHttp: 401,
      codigo: 'CUENTA_NO_DISPONIBLE',
    });
  });

  it('pendiente sin permiso responde 403 REGISTRO_PENDIENTE', async () => {
    const { guard, contexto } = preparar({
      usuario: { ...activo, estado: EstadoUsuario.PENDIENTE_REGISTRO },
    });
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({
      estadoHttp: 403,
      codigo: 'REGISTRO_PENDIENTE',
    });
  });

  it('pendiente con @PermitirPendiente pasa', async () => {
    const { guard, contexto } = preparar({
      pendientePermitido: true,
      usuario: { ...activo, estado: EstadoUsuario.PENDIENTE_REGISTRO },
    });
    await expect(guard.canActivate(contexto)).resolves.toBe(true);
  });
});
