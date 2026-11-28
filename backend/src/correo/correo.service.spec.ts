import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CorreoService } from './correo.service';

const CLAVE = 'clave-brevo-secreta';
const CORREO = {
  para: 'ana@correo.co',
  asunto: 'Bienvenida',
  html: '<p>Hola</p>',
};

function crear(modo: string) {
  const valores: Record<string, string> = {
    MAIL_MODE: modo,
    BREVO_API_KEY: CLAVE,
    BREVO_SENDER_EMAIL: 'no-responder@aerolink.test',
    BREVO_SENDER_NAME: 'Aerolink',
  };
  const config = {
    getOrThrow: (k: string) => valores[k],
  } as unknown as ConfigService;
  return new CorreoService(config, [0, 0, 0]);
}

describe('CorreoService', () => {
  let fetchSimulado: jest.SpyInstance;
  let salida: jest.SpyInstance;
  let errores: string[];

  beforeEach(() => {
    fetchSimulado = jest.spyOn(globalThis, 'fetch');
    salida = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    errores = [];
    jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation((...args: unknown[]) => {
        errores.push(args.map(String).join(' '));
      });
  });
  afterEach(() => jest.restoreAllMocks());

  it('en consola escribe destinatario, asunto y cuerpo y no usa la red', async () => {
    const servicio = crear('consola');
    servicio.enviar(CORREO);
    await servicio.esperarPendientes();
    const texto = (salida.mock.calls as unknown[][])
      .map((c) => String(c[0]))
      .join('');
    expect(texto).toContain('ana@correo.co');
    expect(texto).toContain('Bienvenida');
    expect(texto).toContain('<p>Hola</p>');
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('en memoria guarda el correo, no imprime ni usa la red', async () => {
    const servicio = crear('memoria');
    servicio.enviar(CORREO);
    await servicio.esperarPendientes();
    expect(servicio.ultimoCorreo()).toEqual(CORREO);
    expect(salida).not.toHaveBeenCalled();
    expect(fetchSimulado).not.toHaveBeenCalled();
    servicio.limpiar();
    expect(servicio.ultimoCorreo()).toBeUndefined();
  });

  it('con brevo llama a la API con el remitente configurado', async () => {
    fetchSimulado.mockResolvedValue({ ok: true, status: 201 });
    const servicio = crear('brevo');
    servicio.enviar(CORREO);
    await servicio.esperarPendientes();

    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    const [url, opciones] = fetchSimulado.mock.calls[0] as [
      string,
      { method: string; headers: Record<string, string>; body: string },
    ];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(opciones.method).toBe('POST');
    expect(opciones.headers['api-key']).toBe(CLAVE);
    expect(JSON.parse(opciones.body)).toEqual({
      sender: { email: 'no-responder@aerolink.test', name: 'Aerolink' },
      to: [{ email: 'ana@correo.co' }],
      subject: 'Bienvenida',
      htmlContent: '<p>Hola</p>',
    });
  });

  it('con brevo no envía a @example.test (sin distinguir mayúsculas) y no registra la dirección', async () => {
    const lineas: string[] = [];
    jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((...args: unknown[]) => {
        lineas.push(args.map(String).join(' '));
      });
    fetchSimulado.mockResolvedValue({ ok: true, status: 201 });
    const servicio = crear('brevo');
    servicio.enviar({ ...CORREO, para: 'Comprador001.Demo@EXAMPLE.test' });
    await servicio.esperarPendientes();
    expect(fetchSimulado).not.toHaveBeenCalled();
    expect(lineas).toEqual(['Correo omitido: dominio de prueba']);

    servicio.enviar(CORREO);
    await servicio.esperarPendientes();
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it('en memoria y consola @example.test sigue su curso normal', async () => {
    const memoria = crear('memoria');
    memoria.enviar({ ...CORREO, para: 'x@example.test' });
    await memoria.esperarPendientes();
    expect(memoria.ultimoCorreo()?.para).toBe('x@example.test');
  });

  it('si Brevo falla, reintenta hasta 4 intentos y registra el error sin la clave', async () => {
    fetchSimulado.mockResolvedValue({ ok: false, status: 503 });
    const servicio = crear('brevo');
    servicio.enviar(CORREO);
    await servicio.esperarPendientes();

    expect(fetchSimulado).toHaveBeenCalledTimes(4);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toContain('4 intentos');
    expect(errores[0]).not.toContain(CLAVE);
  });

  it('se detiene en cuanto un reintento tiene éxito', async () => {
    fetchSimulado
      .mockRejectedValueOnce(new Error(`fallo con ${CLAVE}`))
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, status: 201 });
    const servicio = crear('brevo');
    servicio.enviar(CORREO);
    await servicio.esperarPendientes();
    expect(fetchSimulado).toHaveBeenCalledTimes(3);
    expect(errores).toHaveLength(0);
  });

  it('usa esperas crecientes entre intentos', async () => {
    fetchSimulado.mockResolvedValue({ ok: false, status: 500 });
    const esperas: number[] = [];
    jest.spyOn(globalThis, 'setTimeout').mockImplementation(((
      fn: () => void,
      ms: number,
    ) => {
      esperas.push(ms);
      fn();
      return 0;
    }) as unknown as typeof setTimeout);
    const valores: Record<string, string> = {
      MAIL_MODE: 'brevo',
      BREVO_API_KEY: CLAVE,
      BREVO_SENDER_EMAIL: 'a@b.co',
      BREVO_SENDER_NAME: 'Aerolink',
    };
    const servicio = new CorreoService({
      getOrThrow: (k: string) => valores[k],
    } as unknown as ConfigService);
    servicio.enviar(CORREO);
    await servicio.esperarPendientes();
    expect(esperas).toEqual([2000, 10000, 30000]);
  });

  it('enviar no espera el envío ni lanza aunque falle', async () => {
    let terminar: (v: unknown) => void = () => undefined;
    fetchSimulado.mockReturnValue(
      new Promise((resolve) => {
        terminar = resolve;
      }),
    );
    const servicio = crear('brevo');
    const resultado = servicio.enviar(CORREO) as unknown;
    expect(resultado).toBeUndefined();
    // El envío sigue pendiente y la llamada ya volvió.
    terminar({ ok: true, status: 201 });
    await servicio.esperarPendientes();

    fetchSimulado.mockRejectedValue(new Error('sin red'));
    expect(() => servicio.enviar(CORREO)).not.toThrow();
    await servicio.esperarPendientes();
  });

  it('un modo con configuración incompleta no lanza hacia quien llama', async () => {
    const servicio = new CorreoService({
      getOrThrow: () => {
        throw new Error('falta');
      },
    } as unknown as ConfigService);
    expect(() => servicio.enviar(CORREO)).not.toThrow();
    await servicio.esperarPendientes();
  });

  describe('adjuntos (CK9)', () => {
    const PDF = Buffer.from('%PDF-1.7 contenido secreto del pasabordo');
    const CON_ADJUNTO = {
      ...CORREO,
      adjuntos: [{ nombre: 'pasabordo-R000123-14C.pdf', contenido: PDF }],
    };

    it('con brevo manda attachment con el nombre y el contenido en base64', async () => {
      fetchSimulado.mockResolvedValue({ ok: true, status: 201 });
      const servicio = crear('brevo');
      servicio.enviar(CON_ADJUNTO);
      await servicio.esperarPendientes();
      const [, opciones] = fetchSimulado.mock.calls[0] as [
        string,
        { body: string },
      ];
      expect(JSON.parse(opciones.body)).toEqual({
        sender: { email: 'no-responder@aerolink.test', name: 'Aerolink' },
        to: [{ email: 'ana@correo.co' }],
        subject: 'Bienvenida',
        htmlContent: '<p>Hola</p>',
        attachment: [
          {
            name: 'pasabordo-R000123-14C.pdf',
            content: PDF.toString('base64'),
          },
        ],
      });
    });

    it('con brevo y sin adjuntos (o con la lista vacía) el cuerpo no trae attachment', async () => {
      fetchSimulado.mockResolvedValue({ ok: true, status: 201 });
      const servicio = crear('brevo');
      servicio.enviar(CORREO);
      servicio.enviar({ ...CORREO, adjuntos: [] });
      await servicio.esperarPendientes();
      for (const llamada of fetchSimulado.mock.calls as [
        string,
        { body: string },
      ][]) {
        expect(JSON.parse(llamada[1].body)).not.toHaveProperty('attachment');
      }
    });

    it('en consola imprime solo el nombre del adjunto, nunca su contenido', async () => {
      const servicio = crear('consola');
      servicio.enviar(CON_ADJUNTO);
      await servicio.esperarPendientes();
      const texto = (salida.mock.calls as unknown[][])
        .map((c) => String(c[0]))
        .join('');
      expect(texto).toContain('Adjuntos: pasabordo-R000123-14C.pdf');
      expect(texto).not.toContain('contenido secreto');
      expect(texto).not.toContain(PDF.toString('base64'));
      expect(fetchSimulado).not.toHaveBeenCalled();
    });

    it('en consola sin adjuntos no agrega la línea', async () => {
      const servicio = crear('consola');
      servicio.enviar(CORREO);
      await servicio.esperarPendientes();
      const texto = (salida.mock.calls as unknown[][])
        .map((c) => String(c[0]))
        .join('');
      expect(texto).not.toContain('Adjuntos');
    });

    it('en memoria guarda el correo completo con el adjunto', async () => {
      const servicio = crear('memoria');
      servicio.enviar(CON_ADJUNTO);
      await servicio.esperarPendientes();
      expect(servicio.ultimoCorreo()?.adjuntos?.[0].contenido).toBe(PDF);
    });
  });
});
