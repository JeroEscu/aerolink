import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { crearAppE2e as CrearAppE2e } from './utilidades/crear-app-e2e';

// ConfigModule fija FRONTEND_URL al cargar AppModule: se importa la app después de
// cambiar la variable, con los módulos reiniciados.
async function crearApp(
  url: string,
  conLimite = false,
): Promise<NestExpressApplication> {
  process.env.FRONTEND_URL = url;
  jest.resetModules();
  const modulo = (await import('./utilidades/crear-app-e2e')) as {
    crearAppE2e: typeof CrearAppE2e;
  };
  return modulo.crearAppE2e(undefined, { conLimite });
}

const ORIGEN = 'https://ejemplo.pages.dev';

describe('Despliegue (e2e)', () => {
  const anterior = process.env.FRONTEND_URL;
  afterAll(() => {
    if (anterior === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = anterior;
  });

  describe.each([
    ['sin barra final', ORIGEN],
    ['con barra final', `${ORIGEN}/`],
  ])('CORS con FRONTEND_URL %s', (_nombre, url) => {
    let app: NestExpressApplication;

    beforeAll(async () => {
      app = await crearApp(url);
    }, 60000);
    afterAll(async () => {
      await app.close();
    });

    const preflight = (origen: string) =>
      request(app.getHttpServer())
        .options('/api/salud')
        .set('Origin', origen)
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'authorization');

    it('el origen del frontend recibe Access-Control-Allow-Origin igual', async () => {
      const r = await preflight(ORIGEN);
      expect(r.headers['access-control-allow-origin']).toBe(ORIGEN);
    });

    it('otro origen no queda autorizado: la cabecera nunca es su origen', async () => {
      const otro = 'https://otro.example.com';
      const r = await preflight(otro);
      expect(r.headers['access-control-allow-origin']).not.toBe(otro);
      expect(r.headers['access-control-allow-origin']).toBe(ORIGEN);
    });
  });

  describe('salud con límite de peticiones activo', () => {
    let app: NestExpressApplication;

    beforeAll(async () => {
      app = await crearApp(ORIGEN, true);
    }, 60000);
    afterAll(async () => {
      await app.close();
    });

    it('30 peticiones seguidas sin token responden 200', async () => {
      for (let i = 0; i < 30; i++) {
        const r = await request(app.getHttpServer())
          .get('/api/salud')
          .expect(200);
        expect(r.body).toEqual({ estado: 'ok' });
      }
    });
  });
});
