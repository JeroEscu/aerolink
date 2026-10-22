import { ConfigService } from '@nestjs/config';
import { CaptchaService } from './captcha.service';

function crear() {
  return new CaptchaService({
    getOrThrow: () => 'secreto-turnstile',
  } as unknown as ConfigService);
}

describe('CaptchaService.verificar', () => {
  let fetchSimulado: jest.SpyInstance;

  beforeEach(() => {
    fetchSimulado = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => jest.restoreAllMocks());

  it('acepta cuando Turnstile responde success: true y envía secret, response y remoteip', async () => {
    fetchSimulado.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true }),
    });
    await expect(crear().verificar('tok', '1.2.3.4')).resolves.toBe(true);

    const [url, opciones] = fetchSimulado.mock.calls[0] as [
      string,
      { method: string; body: URLSearchParams },
    ];
    expect(url).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
    expect(opciones.method).toBe('POST');
    expect(opciones.body.get('secret')).toBe('secreto-turnstile');
    expect(opciones.body.get('response')).toBe('tok');
    expect(opciones.body.get('remoteip')).toBe('1.2.3.4');
  });

  it('rechaza cuando Turnstile responde success: false', async () => {
    fetchSimulado.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: false }),
    });
    await expect(crear().verificar('tok')).resolves.toBe(false);
  });

  it('rechaza si la respuesta HTTP no es 2xx', async () => {
    fetchSimulado.mockResolvedValue({ ok: false, status: 500 });
    await expect(crear().verificar('tok')).resolves.toBe(false);
  });

  it('un error de red cuenta como inválido (falla cerrado)', async () => {
    fetchSimulado.mockRejectedValue(new Error('sin red'));
    await expect(crear().verificar('tok')).resolves.toBe(false);
  });

  it('una respuesta que no es JSON cuenta como inválido', async () => {
    fetchSimulado.mockResolvedValue({
      ok: true,
      json: () => Promise.reject(new Error('no es json')),
    });
    await expect(crear().verificar('tok')).resolves.toBe(false);
  });
});
