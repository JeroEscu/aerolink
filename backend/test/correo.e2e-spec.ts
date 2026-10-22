import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';

describe('Correo (e2e)', () => {
  let app: NestExpressApplication;
  let correo: CorreoService;
  let fetchEspia: jest.SpyInstance;

  beforeAll(async () => {
    app = await crearAppE2e();
    correo = app.get(CorreoService);
  });

  beforeEach(() => {
    correo.limpiar();
    fetchEspia = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app.close();
  });

  it('con MAIL_MODE=memoria la prueba lee el último correo enviado', async () => {
    const salida = jest.spyOn(process.stdout, 'write');
    await request(app.getHttpServer())
      .post('/api/pruebas/correo')
      .send({ para: 'ana@correo.co' })
      .expect(201);
    await correo.esperarPendientes();

    const ultimo = correo.ultimoCorreo();
    expect(ultimo?.para).toBe('ana@correo.co');
    expect(ultimo?.asunto).toBe('Correo de prueba');
    expect(ultimo?.html).toContain('<html lang="es">');
    expect(ultimo?.html).toContain('Hola &lt;Ana&gt;');
    expect(fetchEspia).not.toHaveBeenCalled();
    const impreso = (salida.mock.calls as unknown[][])
      .map((c) => String(c[0]))
      .join('');
    expect(impreso).not.toContain('ana@correo.co');
  });
});
