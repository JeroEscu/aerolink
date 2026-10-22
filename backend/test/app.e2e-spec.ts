import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { crearAppE2e } from './utilidades/crear-app-e2e';

describe('Salud (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await crearAppE2e();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/salud responde 200 con { estado: "ok" } contra aerolink_test', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/api/salud')
      .expect(200);
    expect(respuesta.body).toEqual({ estado: 'ok' });
  });
});
