import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ErrorApi } from '../common/errores/error-api';
import { generarHash, verificar } from '../common/seguridad/contrasenas';
import {
  CambioContrasenaService,
  MENSAJE_ACTUAL_INCORRECTA,
  MENSAJE_CONTRASENA_ACTUALIZADA,
  MENSAJE_NUEVA_IGUAL,
} from './cambio-contrasena.service';
import {
  CambiarContrasenaDto,
  MENSAJE_CONFIRMACION_DISTINTA,
} from './dto/cambiar-contrasena.dto';

// Varias operaciones argon2 por prueba: con el resto de suites en paralelo superan los 5 s por defecto.
jest.setTimeout(30_000);

const ACTUAL = 'Clave#Segura1';
const NUEVA = 'Otra#Clave22';

function dto(
  cambios: Partial<CambiarContrasenaDto> = {},
): CambiarContrasenaDto {
  return {
    contrasenaActual: ACTUAL,
    contrasenaNueva: NUEVA,
    confirmacionContrasena: NUEVA,
    ...cambios,
  };
}

async function capturar(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error.');
}

describe('CambioContrasenaService', () => {
  let hashActual: string;

  beforeAll(async () => {
    hashActual = await generarHash(ACTUAL);
  });

  function preparar(cuenta: object | null = { contrasenaHash: hashActual }) {
    const consulta = {
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(cuenta),
    };
    const usuarios = {
      createQueryBuilder: jest.fn(() => consulta),
      update: jest.fn().mockResolvedValue(undefined),
    };
    return {
      servicio: new CambioContrasenaService(usuarios as never),
      usuarios,
      consulta,
    };
  }

  it('con la actual correcta guarda un hash argon2id nuevo y confirma', async () => {
    const t = preparar();
    const r = await t.servicio.cambiar('id-1', dto());
    expect(r).toEqual({ mensaje: MENSAJE_CONTRASENA_ACTUALIZADA });
    expect(t.usuarios.update).toHaveBeenCalledTimes(1);
    const [criterio, cambios] = t.usuarios.update.mock.calls[0] as [
      object,
      { contrasenaHash: string },
    ];
    expect(criterio).toEqual({ idUsuario: 'id-1' });
    // Solo se actualiza el hash: ni intentos ni estado.
    expect(Object.keys(cambios)).toEqual(['contrasenaHash']);
    expect(cambios.contrasenaHash).toMatch(/^\$argon2id\$/);
    expect(cambios.contrasenaHash).not.toContain(NUEVA);
    expect(await verificar(cambios.contrasenaHash, NUEVA)).toBe(true);
    expect(await verificar(cambios.contrasenaHash, ACTUAL)).toBe(false);
  });

  it('lee el hash con addSelect, porque la columna no se selecciona por defecto', async () => {
    const t = preparar();
    await t.servicio.cambiar('id-1', dto());
    expect(t.consulta.addSelect).toHaveBeenCalledWith('u.contrasenaHash');
    expect(t.consulta.where).toHaveBeenCalledWith('u.idUsuario = :idUsuario', {
      idUsuario: 'id-1',
    });
  });

  it('actual incorrecta: 400 CONTRASENA_ACTUAL_INCORRECTA en contrasenaActual, sin escribir', async () => {
    const t = preparar();
    const error = await capturar(
      t.servicio.cambiar('id-1', dto({ contrasenaActual: 'Mala#Clave99' })),
    );
    expect(error.estadoHttp).toBe(400);
    expect(error.codigo).toBe('CONTRASENA_ACTUAL_INCORRECTA');
    expect(error.errores).toEqual([
      { campo: 'contrasenaActual', mensaje: MENSAJE_ACTUAL_INCORRECTA },
    ]);
    // Nada se escribe: ni el hash, ni intentos_fallidos, ni el estado (RNF-04).
    expect(t.usuarios.update).not.toHaveBeenCalled();
  });

  it('nueva igual a la actual: 400 VALIDACION en contrasenaNueva, sin escribir', async () => {
    const t = preparar();
    const error = await capturar(
      t.servicio.cambiar(
        'id-1',
        dto({ contrasenaNueva: ACTUAL, confirmacionContrasena: ACTUAL }),
      ),
    );
    expect(error.estadoHttp).toBe(400);
    expect(error.codigo).toBe('VALIDACION');
    expect(error.errores).toEqual([
      { campo: 'contrasenaNueva', mensaje: MENSAJE_NUEVA_IGUAL },
    ]);
    expect(t.usuarios.update).not.toHaveBeenCalled();
  });

  it('con la actual incorrecta no revela si la nueva coincide con la actual', async () => {
    const t = preparar();
    const error = await capturar(
      t.servicio.cambiar(
        'id-1',
        dto({
          contrasenaActual: 'Mala#Clave99',
          contrasenaNueva: ACTUAL,
          confirmacionContrasena: ACTUAL,
        }),
      ),
    );
    expect(error.codigo).toBe('CONTRASENA_ACTUAL_INCORRECTA');
  });

  it('una cuenta que ya no existe responde 404', async () => {
    const t = preparar(null);
    const error = await capturar(t.servicio.cambiar('id-1', dto()));
    expect(error.estadoHttp).toBe(404);
  });
});

describe('CambiarContrasenaDto', () => {
  async function errores(valores: Record<string, unknown>) {
    const instancia = plainToInstance(CambiarContrasenaDto, valores);
    const resultado = await validate(instancia, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    return Object.fromEntries(
      resultado.map((e) => [e.property, Object.values(e.constraints ?? {})]),
    );
  }

  it('acepta una petición correcta', async () => {
    expect(await errores({ ...dto() })).toEqual({});
  });

  it.each([
    'Co1#a',
    'sin-mayuscula1#',
    'SIN-MINUSCULA1#',
    'SinNumero#x',
    'SinEspecial1x',
  ])(
    'la nueva «%s» sin el formato de RNF-03 falla en contrasenaNueva',
    async (nueva) => {
      const e = await errores({
        ...dto({ contrasenaNueva: nueva, confirmacionContrasena: nueva }),
      });
      expect(Object.keys(e)).toEqual(['contrasenaNueva']);
      expect(e.contrasenaNueva[0]).toMatch(/^La contraseña debe tener/);
    },
  );

  it('una confirmación que no coincide falla en confirmacionContrasena', async () => {
    const e = await errores({
      ...dto({ confirmacionContrasena: 'Otra#Clave23' }),
    });
    expect(e).toEqual({
      confirmacionContrasena: [MENSAJE_CONFIRMACION_DISTINTA],
    });
  });

  it('una confirmación ausente falla en confirmacionContrasena', async () => {
    const e = await errores({
      contrasenaActual: ACTUAL,
      contrasenaNueva: NUEVA,
    });
    expect(Object.keys(e)).toEqual(['confirmacionContrasena']);
  });

  it.each(['', 'x'.repeat(65), 123])(
    'una contraseña actual vacía, de más de 64 caracteres o no textual (%p) falla en contrasenaActual',
    async (actual) => {
      const e = await errores({ ...dto(), contrasenaActual: actual });
      expect(Object.keys(e)).toEqual(['contrasenaActual']);
      expect(e.contrasenaActual).toContain('Escribe tu contraseña actual.');
    },
  );

  it('rechaza campos no declarados', async () => {
    const e = await errores({ ...dto(), usuario: 'otro' });
    expect(Object.keys(e)).toEqual(['usuario']);
  });
});
