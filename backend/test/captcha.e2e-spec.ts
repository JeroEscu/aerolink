import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { CaptchaService } from '../src/captcha/captcha.service';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';

describe('CAPTCHA y límite de peticiones (e2e)', () => {
  let app: NestExpressApplication;
  const verificar = jest.fn<Promise<boolean>, [string, string | undefined]>();

  beforeAll(async () => {
    app = await crearAppE2e(
      (constructor) =>
        constructor.overrideProvider(CaptchaService).useValue({ verificar }),
      { conLimite: true },
    );
  });

  beforeEach(() => verificar.mockReset());

  afterAll(async () => {
    await app.close();
  });

  const conCaptcha = (token?: string) => {
    const peticion = request(app.getHttpServer()).post('/api/pruebas/captcha');
    return token === undefined
      ? peticion
      : peticion.set('X-Turnstile-Token', token);
  };

  it('sin token responde 400 CAPTCHA_INVALIDO y no consulta a Turnstile', async () => {
    const r = await conCaptcha().expect(400);
    expect(r.body as CuerpoError).toMatchObject({
      estadoHttp: 400,
      codigo: 'CAPTCHA_INVALIDO',
    });
    expect(verificar).not.toHaveBeenCalled();
  });

  it('un token vacío también es inválido', async () => {
    await conCaptcha('   ').expect(400);
    expect(verificar).not.toHaveBeenCalled();
  });

  it('si Turnstile rechaza el token responde 400 CAPTCHA_INVALIDO', async () => {
    verificar.mockResolvedValue(false);
    const r = await conCaptcha('malo').expect(400);
    expect((r.body as CuerpoError).codigo).toBe('CAPTCHA_INVALIDO');
    expect(verificar).toHaveBeenCalledWith('malo', expect.any(String));
  });

  it('si Turnstile acepta el token la petición sigue', async () => {
    verificar.mockResolvedValue(true);
    const r = await conCaptcha('bueno').expect(201);
    expect(r.body).toEqual({ ok: true });
  });

  it('la solicitud 11 en un minuto responde 429 en el formato único', async () => {
    const llamar = () =>
      request(app.getHttpServer()).get('/api/pruebas/limitada');
    for (let i = 1; i <= 10; i++) {
      await llamar().expect(200);
    }
    const r = await llamar().expect(429);
    expect(r.body as CuerpoError).toMatchObject({
      estadoHttp: 429,
      codigo: 'DEMASIADAS_SOLICITUDES',
      ruta: '/api/pruebas/limitada',
    });
  });
});
