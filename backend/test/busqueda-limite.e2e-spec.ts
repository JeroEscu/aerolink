import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CaptchaService } from '../src/captcha/captcha.service';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Límite de peticiones de la búsqueda de vuelos (e2e, U5)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e(
      (constructor) =>
        constructor
          .overrideProvider(CaptchaService)
          .useValue({ verificar: () => Promise.resolve(true) }),
      { conLimite: true },
    );
    ds = app.get(DataSource);
    await limpiarBase(ds);
  });

  afterAll(async () => {
    await app.close();
  });

  it('B1.8: 60 solicitudes en un minuto responden 200 y la 61 responde 429; el límite de /auth no cambia', async () => {
    const buscar = () => request(app.getHttpServer()).get('/api/vuelos');
    for (let i = 1; i <= 60; i += 1) {
      await buscar().expect(200);
    }
    const r = await buscar().expect(429);
    expect((r.body as CuerpoError).codigo).toBe('DEMASIADAS_SOLICITUDES');

    // El contador de la búsqueda no consume el de /auth (10 por minuto).
    const iniciar = () =>
      request(app.getHttpServer())
        .post('/api/auth/iniciar-sesion')
        .set('X-Turnstile-Token', 'valido')
        .send({ identificador: 'nadie', contrasena: 'Clave#Segura1' });
    for (let i = 1; i <= 10; i += 1) {
      await iniciar().expect(401);
    }
    await iniciar().expect(429);

    // Otras rutas públicas de vuelos no tienen ese límite.
    await request(app.getHttpServer())
      .get('/api/vuelos/destacados')
      .expect(200);
  });
});
