import { proxiesDeConfianza, validarEntorno } from './validar-entorno';

function entornoBase(): Record<string, string> {
  return {
    PORT: '3000',
    FRONTEND_URL: 'http://localhost:4200',
    BACKEND_URL: 'http://localhost:3000',
    DB_HOST: 'localhost',
    DB_PORT: '5433',
    DB_USER: 'aerolink',
    DB_PASSWORD: 'x',
    DB_NAME: 'aerolink',
    DB_SSL: 'false',
    JWT_SECRET: 'x',
    JWT_EXPIRES_IN_SECONDS: '1800',
    TURNSTILE_SECRET_KEY: 'x',
    ROOT_USUARIO: 'root',
    ROOT_PASSWORD_INICIAL: 'x',
    ROOT_CORREO: 'root@aerolink.test',
    MAIL_MODE: 'memoria',
    STORAGE_MODE: 'local',
  };
}

describe('validarEntorno', () => {
  it('acepta un entorno completo sin variables de Brevo ni de Supabase', () => {
    const entorno = entornoBase();
    expect(validarEntorno(entorno)).toBe(entorno);
  });

  it.each(Object.keys(entornoBase()))(
    'si falta %s, el mensaje nombra la variable',
    (nombre) => {
      const entorno = entornoBase();
      delete entorno[nombre];
      expect(() => validarEntorno(entorno)).toThrow(
        `Falta la variable de entorno ${nombre}`,
      );
    },
  );

  it('trata una variable vacía como faltante', () => {
    const entorno = { ...entornoBase(), JWT_SECRET: '  ' };
    expect(() => validarEntorno(entorno)).toThrow('JWT_SECRET');
  });

  it('exige las variables BREVO_* solo con MAIL_MODE=brevo', () => {
    const entorno = { ...entornoBase(), MAIL_MODE: 'brevo' };
    expect(() => validarEntorno(entorno)).toThrow('BREVO_API_KEY');
    expect(() =>
      validarEntorno({
        ...entorno,
        BREVO_API_KEY: 'x',
        BREVO_SENDER_EMAIL: 'a@b.co',
        BREVO_SENDER_NAME: 'Aerolink',
      }),
    ).not.toThrow();
  });

  it('exige las variables SUPABASE_* solo con STORAGE_MODE=supabase', () => {
    const entorno = { ...entornoBase(), STORAGE_MODE: 'supabase' };
    expect(() => validarEntorno(entorno)).toThrow('SUPABASE_URL');
    expect(() =>
      validarEntorno({
        ...entorno,
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_SECRET_KEY: 'x',
        SUPABASE_BUCKET_PERFILES: 'perfiles',
        SUPABASE_BUCKET_VUELOS: 'vuelos',
      }),
    ).not.toThrow();
    expect(() =>
      validarEntorno({
        ...entorno,
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_SECRET_KEY: 'x',
        SUPABASE_BUCKET_PERFILES: 'perfiles',
      }),
    ).toThrow('SUPABASE_BUCKET_VUELOS');
  });

  it.each([
    ['MAIL_MODE', 'correo'],
    ['STORAGE_MODE', 'disco'],
    ['DB_SSL', 'si'],
  ])('rechaza %s=%s con un mensaje que nombra la variable', (nombre, valor) => {
    expect(() => validarEntorno({ ...entornoBase(), [nombre]: valor })).toThrow(
      `${nombre} debe ser`,
    );
  });

  it.each(['PORT', 'DB_PORT', 'JWT_EXPIRES_IN_SECONDS'])(
    'rechaza %s que no sea un entero positivo',
    (nombre) => {
      expect(() =>
        validarEntorno({ ...entornoBase(), [nombre]: 'abc' }),
      ).toThrow(`${nombre} debe ser un número entero positivo`);
    },
  );

  it.each(['consola', 'memoria'])(
    'rechaza MAIL_MODE=%s con NODE_ENV=production',
    (modo) => {
      expect(() =>
        validarEntorno({
          ...entornoBase(),
          NODE_ENV: 'production',
          MAIL_MODE: modo,
        }),
      ).toThrow('MAIL_MODE no puede ser consola ni memoria');
    },
  );

  it('acepta consola y memoria fuera de producción', () => {
    for (const modo of ['consola', 'memoria']) {
      expect(() =>
        validarEntorno({
          ...entornoBase(),
          NODE_ENV: 'development',
          MAIL_MODE: modo,
        }),
      ).not.toThrow();
    }
  });

  it('acepta brevo en producción', () => {
    expect(() =>
      validarEntorno({
        ...entornoBase(),
        NODE_ENV: 'production',
        MAIL_MODE: 'brevo',
        BREVO_API_KEY: 'x',
        BREVO_SENDER_EMAIL: 'a@b.co',
        BREVO_SENDER_NAME: 'Aerolink',
      }),
    ).not.toThrow();
  });

  describe('TRUST_PROXY (opcional)', () => {
    it.each([undefined, '', '  ', '0', '1', '2', '10'])(
      'acepta %j',
      (valor) => {
        const entorno: Record<string, string> = entornoBase();
        if (valor !== undefined) {
          entorno.TRUST_PROXY = valor;
        }
        expect(() => validarEntorno(entorno)).not.toThrow();
      },
    );

    it.each(['-1', '11', '1.5', 'dos', '01', '1e1', '100'])(
      'rechaza %j y nombra la variable',
      (valor) => {
        expect(() =>
          validarEntorno({ ...entornoBase(), TRUST_PROXY: valor }),
        ).toThrow('TRUST_PROXY');
      },
    );

    it('no incluye el valor inválido en el mensaje', () => {
      expect(() =>
        validarEntorno({ ...entornoBase(), TRUST_PROXY: 'valor-secreto' }),
      ).toThrow(/^(?!.*valor-secreto)/);
    });
  });

  describe('proxiesDeConfianza', () => {
    it.each([
      [undefined, 0],
      [null, 0],
      ['', 0],
      ['0', 0],
      ['1', 1],
      [' 3 ', 3],
      ['10', 10],
      ['11', null],
      ['x', null],
      ['-1', null],
    ])('%j → %j', (valor, esperado) => {
      expect(proxiesDeConfianza(valor)).toBe(esperado);
    });
  });

  it('no incluye valores de variables en los mensajes', () => {
    expect(() =>
      validarEntorno({ ...entornoBase(), MAIL_MODE: 'valor-secreto' }),
    ).toThrow(/^(?!.*valor-secreto)/);
  });
});
