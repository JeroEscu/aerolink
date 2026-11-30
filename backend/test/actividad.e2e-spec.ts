import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CaptchaService } from '../src/captcha/captcha.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { CONTRASENA_PRUEBA, crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Última actividad del usuario (RC4, criterio 7) (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: () => Promise.resolve(true) }),
    );
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  /** Deja la actividad en un instante viejo y conocido, y devuelve ese instante. */
  const envejecer = async (id: string): Promise<number> => {
    await dataSource.query(
      `UPDATE usuario SET fecha_ultima_actividad = now() - interval '3 days'
       WHERE id_usuario = $1`,
      [id],
    );
    return actividad(id);
  };

  const actividad = async (id: string): Promise<number> => {
    const filas: { fecha: Date }[] = await dataSource.query(
      `SELECT fecha_ultima_actividad AS fecha FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    return new Date(filas[0].fecha).getTime();
  };

  it('una cuenta nueva tiene fecha de actividad (P5a: DEFAULT now())', async () => {
    const antes = Date.now() - 5_000;
    const c = await crearCuenta(dataSource);
    expect(await actividad(c.id)).toBeGreaterThan(antes);
  });

  it('iniciar sesión correctamente actualiza la actividad', async () => {
    const c = await crearCuenta(dataSource);
    const vieja = await envejecer(c.id);
    await request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador: c.usuario, contrasena: CONTRASENA_PRUEBA })
      .expect(200);
    const nueva = await actividad(c.id);
    expect(nueva).toBeGreaterThan(vieja + 2 * 24 * 3_600_000);
    expect(Date.now() - nueva).toBeLessThan(60_000);
  });

  it('una contraseña incorrecta no la actualiza', async () => {
    const c = await crearCuenta(dataSource);
    const vieja = await envejecer(c.id);
    await request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador: c.usuario, contrasena: 'Otra#Clave9' })
      .expect(401);
    expect(await actividad(c.id)).toBe(vieja);
  });

  it('renovar la sesión actualiza la actividad', async () => {
    const c = await crearCuenta(dataSource);
    const vieja = await envejecer(c.id);
    await request(app.getHttpServer())
      .post('/api/auth/renovar')
      .set('Authorization', `Bearer ${firmarToken(c.id)}`)
      .expect(200);
    const nueva = await actividad(c.id);
    expect(nueva).toBeGreaterThan(vieja + 2 * 24 * 3_600_000);
    expect(Date.now() - nueva).toBeLessThan(60_000);
  });

  it('una búsqueda, abrir una página o leer la sesión no la cambian', async () => {
    const c = await crearCuenta(dataSource);
    const vieja = await envejecer(c.id);
    const token = firmarToken(c.id);
    await request(app.getHttpServer())
      .get('/api/vuelos')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/vuelos/destacados')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/usuarios/yo')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(await actividad(c.id)).toBe(vieja);
  });
});
