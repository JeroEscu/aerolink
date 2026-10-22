import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Renovación de la sesión (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  const renovar = (token?: string) => {
    const peticion = request(app.getHttpServer()).post('/api/auth/renovar');
    return token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;
  };
  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;

  it('con un token válido responde 200 con un token nuevo de 30 minutos', async () => {
    const c = await crearCuenta(dataSource);
    const antes = Date.now();
    const r = await renovar(firmarToken(c.id)).expect(200);
    const { token, expiraEn, ...resto } = r.body as {
      token: string;
      expiraEn: string;
    };
    expect(token.split('.')).toHaveLength(3);
    expect(resto).toEqual({});
    const dura = new Date(expiraEn).getTime() - antes;
    expect(expiraEn).toMatch(/Z$/);
    expect(dura).toBeGreaterThan(29 * 60_000);
    expect(dura).toBeLessThan(31 * 60_000);

    // El token nuevo sirve.
    await request(app.getHttpServer())
      .get('/api/usuarios/yo')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('sin token responde 401 NO_AUTENTICADO', async () => {
    const r = await renovar().expect(401);
    expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
  });

  it('con un token vencido responde 401', async () => {
    const c = await crearCuenta(dataSource);
    const vencido = firmarToken(c.id, {
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const r = await renovar(vencido).expect(401);
    expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
  });

  it('con un token mal firmado responde 401', async () => {
    const c = await crearCuenta(dataSource);
    const r = await renovar(
      firmarToken(c.id, { secreto: 'otro-secreto-distinto-del-servidor' }),
    ).expect(401);
    expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
  });

  it.each([
    ['BLOQUEADO', { estado: EstadoUsuario.BLOQUEADO }],
    ['DESACTIVADO', { estado: EstadoUsuario.DESACTIVADO }],
    ['eliminada', { eliminado: true }],
  ])('cuenta %s: 401 CUENTA_NO_DISPONIBLE', async (_n, opciones) => {
    const c = await crearCuenta(dataSource, opciones);
    const r = await renovar(firmarToken(c.id)).expect(401);
    expect(cuerpo(r).codigo).toBe('CUENTA_NO_DISPONIBLE');
  });

  it('un administrador pendiente sí puede renovar', async () => {
    const p = await crearCuenta(dataSource, {
      tipo: TipoUsuario.ADMINISTRADOR,
      estado: EstadoUsuario.PENDIENTE_REGISTRO,
    });
    const r = await renovar(firmarToken(p.id)).expect(200);
    expect((r.body as { token: string }).token).toBeDefined();
  });
});
