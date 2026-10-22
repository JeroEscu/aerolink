import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CaptchaService } from '../src/captcha/captcha.service';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Límite de peticiones de /api/auth (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e(
      (constructor) =>
        constructor
          .overrideProvider(CaptchaService)
          .useValue({ verificar: () => Promise.resolve(true) }),
      { conLimite: true },
    );
    dataSource = app.get(DataSource);
    await limpiarBase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('la solicitud 11 en un minuto a iniciar-sesion responde 429', async () => {
    const enviar = () =>
      request(app.getHttpServer())
        .post('/api/auth/iniciar-sesion')
        .set('X-Turnstile-Token', 'valido')
        .send({ identificador: 'nadie', contrasena: 'Clave#Segura1' });

    for (let i = 1; i <= 10; i += 1) {
      const r = await enviar();
      expect(r.status).toBe(401);
    }
    const r = await enviar().expect(429);
    expect((r.body as CuerpoError).codigo).toBe('DEMASIADAS_SOLICITUDES');
  });
});
