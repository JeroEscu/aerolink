import { JwtService } from '@nestjs/jwt';
import { AutenticacionGuard } from '../auth/guards/autenticacion.guard';
import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { CHECKIN_TOKEN_MINUTOS } from './constantes-check-in';
import {
  AUDIENCIA_CHECKIN,
  MENSAJE_CHECKIN_VENCIDO,
  TokenCheckinService,
} from './token-check-in.service';

const SECRETO = 'secreto-de-pruebas-unitarias';
const RESERVA = '11111111-1111-4111-8111-111111111111';
const CLIENTE = '22222222-2222-4222-8222-222222222222';
const TIQUETE = '33333333-3333-4333-8333-333333333333';

function crear() {
  const jwt = new JwtService({
    secret: SECRETO,
    signOptions: { expiresIn: 3600 },
  });
  return { jwt, servicio: new TokenCheckinService(jwt) };
}

const vencido = {
  estadoHttp: 409,
  codigo: 'CHECKIN_VENCIDO',
  message: MENSAJE_CHECKIN_VENCIDO,
};

describe('TokenCheckinService (plan §4.1)', () => {
  it('emite un token que verifica con la reserva, la modalidad y los tiquetes', async () => {
    const { servicio } = crear();
    const token = await servicio.emitir({
      res: RESERVA,
      mod: 'RAPIDO',
      tiq: [{ id: TIQUETE, correo: 'ana@correo.co' }],
    });
    await expect(servicio.verificar(token)).resolves.toEqual({
      res: RESERVA,
      mod: 'RAPIDO',
      tiq: [{ id: TIQUETE, correo: 'ana@correo.co' }],
    });
  });

  it('el identificado lleva el cliente y la carga no trae sub', async () => {
    const { servicio, jwt } = crear();
    const token = await servicio.emitir({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
    const carga = jwt.decode<Record<string, unknown>>(token);
    expect(carga).toMatchObject({
      prp: 'CHECKIN',
      aud: AUDIENCIA_CHECKIN,
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
    expect(carga).not.toHaveProperty('sub');
    expect(carga).not.toHaveProperty('tiq');
    await expect(servicio.verificar(token)).resolves.toEqual({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
  });

  it(`vence a los ${CHECKIN_TOKEN_MINUTOS} minutos`, async () => {
    const { servicio, jwt } = crear();
    const token = await servicio.emitir({ res: RESERVA, mod: 'RAPIDO' });
    const { iat, exp } = jwt.decode<{ iat: number; exp: number }>(token);
    expect(exp - iat).toBe(CHECKIN_TOKEN_MINUTOS * 60);
  });

  it('un token vencido responde 409 CHECKIN_VENCIDO', async () => {
    const { servicio, jwt } = crear();
    const token = await jwt.signAsync(
      { prp: 'CHECKIN', res: RESERVA, mod: 'RAPIDO' },
      { audience: AUDIENCIA_CHECKIN, expiresIn: -10 },
    );
    await expect(servicio.verificar(token)).rejects.toMatchObject(vencido);
  });

  it.each([undefined, '', 'no-es-un-jwt'])(
    'ausente o inválido (%p) responde 409 CHECKIN_VENCIDO',
    async (token) => {
      await expect(crear().servicio.verificar(token)).rejects.toMatchObject(
        vencido,
      );
    },
  );

  it('firmado con otro secreto responde 409 CHECKIN_VENCIDO', async () => {
    const { servicio } = crear();
    const ajeno = new JwtService({ secret: 'otro-secreto' });
    const token = await ajeno.signAsync(
      { prp: 'CHECKIN', res: RESERVA, mod: 'RAPIDO' },
      { audience: AUDIENCIA_CHECKIN, expiresIn: 600 },
    );
    await expect(servicio.verificar(token)).rejects.toMatchObject(vencido);
  });

  it('una sesión (sub, sin audiencia ni propósito) no sirve de token de check-in', async () => {
    const { servicio, jwt } = crear();
    const sesion = await jwt.signAsync({ sub: CLIENTE });
    await expect(servicio.verificar(sesion)).rejects.toMatchObject(vencido);
  });

  it('un token con otra audiencia no sirve', async () => {
    const { servicio, jwt } = crear();
    const token = await jwt.signAsync(
      { prp: 'CHECKIN', res: RESERVA, mod: 'RAPIDO' },
      { audience: 'otra-audiencia' },
    );
    await expect(servicio.verificar(token)).rejects.toMatchObject(vencido);
  });

  it('con la audiencia pero sin el propósito, o con sub, no sirve', async () => {
    const { servicio, jwt } = crear();
    const sinPropósito = await jwt.signAsync(
      { res: RESERVA, mod: 'RAPIDO' },
      { audience: AUDIENCIA_CHECKIN },
    );
    const conSub = await jwt.signAsync(
      { prp: 'CHECKIN', sub: CLIENTE, res: RESERVA, mod: 'RAPIDO' },
      { audience: AUDIENCIA_CHECKIN },
    );
    await expect(servicio.verificar(sinPropósito)).rejects.toMatchObject(
      vencido,
    );
    await expect(servicio.verificar(conSub)).rejects.toMatchObject(vencido);
  });

  it.each([
    ['reserva que no es UUID', { res: 'abc', mod: 'RAPIDO' }],
    ['modalidad desconocida', { res: RESERVA, mod: 'OTRA' }],
    ['identificado sin cliente', { res: RESERVA, mod: 'IDENTIFICADO' }],
    ['rápido con cliente', { res: RESERVA, mod: 'RAPIDO', cli: CLIENTE }],
    ['tiquetes que no son lista', { res: RESERVA, mod: 'RAPIDO', tiq: 'x' }],
    [
      'tiquete sin correo',
      { res: RESERVA, mod: 'RAPIDO', tiq: [{ id: TIQUETE }] },
    ],
  ])('contenido inválido (%s) responde 409 CHECKIN_VENCIDO', async (_n, c) => {
    const { servicio, jwt } = crear();
    const token = await jwt.signAsync(
      { prp: 'CHECKIN', ...c },
      { audience: AUDIENCIA_CHECKIN },
    );
    await expect(servicio.verificar(token)).rejects.toMatchObject(vencido);
  });

  it('un token de check-in no pasa el guard de sesión (ni con sub forzado)', async () => {
    const { servicio, jwt } = crear();
    const token = await servicio.emitir({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
    const peticion = { headers: { authorization: `Bearer ${token}` } };
    const contexto = {
      getHandler: () => 'h',
      getClass: () => 'c',
      switchToHttp: () => ({ getRequest: () => peticion }),
    } as unknown as ExecutionContext;
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const repo = { findOne: jest.fn() };
    const guard = new AutenticacionGuard(
      reflector,
      jwt,
      repo as unknown as Repository<Usuario>,
    );
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({
      estadoHttp: 401,
      codigo: 'NO_AUTENTICADO',
    });
    expect(repo.findOne).not.toHaveBeenCalled();
  });
});
