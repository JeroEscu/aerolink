import { Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { Genero } from '../common/enums/genero.enum';
import { TipoDocumento } from '../common/enums/tipo-documento.enum';
import { ErrorApi } from '../common/errores/error-api';
import { Cliente } from '../usuarios/entities/cliente.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { RegistroDto } from './dto/registro.dto';
import { RegistroService } from './registro.service';

const IMAGEN = { buffer: Buffer.from('png'), size: 3 };

function dtoBase(cambios: Partial<RegistroDto> = {}): RegistroDto {
  return {
    tipoDocumento: TipoDocumento.CEDULA_CIUDADANIA,
    dni: '1234567890',
    nombres: 'Ana María',
    apellidos: 'Pérez',
    fechaNacimiento: '1990-05-20',
    paisNacimiento: 'CO',
    departamentoNacimiento: '66',
    municipioNacimiento: '66682',
    direccionFacturacion: 'Calle 1 # 2-3',
    genero: Genero.FEMENINO,
    correo: 'ana@correo.co',
    usuario: 'ana.p',
    contrasena: 'Clave#Segura1',
    suscritoNoticias: false,
    aceptaTratamientoDatos: true,
    ...cambios,
  };
}

function preparar(repetidos: Partial<Record<string, boolean>> = {}) {
  const orden: string[] = [];
  const guardados: Record<string, unknown>[] = [];

  const manager = {
    create: jest.fn((_entidad: unknown, datos: object) => ({ ...datos })),
    save: jest.fn((entidad: Record<string, unknown>) => {
      orden.push('guardar');
      guardados.push(entidad);
      return Promise.resolve({ idUsuario: 'id-1', ...entidad });
    }),
  };
  const dataSource = {
    transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) => {
      orden.push('transaccion');
      return cb(manager);
    }),
  };
  const usuarios = {
    query: jest.fn(() => {
      orden.push('unicidad');
      return Promise.resolve([
        { correo: false, usuario: false, dni: false, ...repetidos },
      ]);
    }),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const almacenamiento = {
    validarImagenPerfil: jest.fn(() => {
      orden.push('validar-imagen');
    }),
    guardarImagenPerfil: jest.fn(() => {
      orden.push('subir-imagen');
      return Promise.resolve({ url: 'http://x/archivos/perfiles/a.png' });
    }),
    borrar: jest.fn().mockResolvedValue(undefined),
  };
  const tokens = {
    emitir: jest.fn(() => {
      orden.push('token');
      return Promise.resolve({
        token: 'jwt',
        expiraEn: '2026-10-18T12:30:00Z',
      });
    }),
  };
  const ubicaciones = {
    validarLugarNacimiento: jest.fn(() => {
      orden.push('lugar');
      return Promise.resolve();
    }),
  };
  const servicioUsuarios = new UsuariosService(undefined as never);

  const servicio = new RegistroService(
    usuarios as never,
    dataSource as never,
    almacenamiento as never,
    tokens as never,
    servicioUsuarios,
    ubicaciones as never,
  );
  return {
    servicio,
    ubicaciones,
    manager,
    dataSource,
    usuarios,
    almacenamiento,
    tokens,
    orden,
    guardados,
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

describe('RegistroService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('sigue el orden: validar imagen, lugar, unicidad, crear cuenta, subir foto, token', async () => {
    const t = preparar();
    await t.servicio.registrar(dtoBase(), IMAGEN);
    expect(t.orden).toEqual([
      'validar-imagen',
      'lugar',
      'unicidad',
      'transaccion',
      'guardar',
      'guardar',
      'subir-imagen',
      'token',
    ]);
  });

  it('valida el lugar con los tres códigos y guarda los códigos, no texto', async () => {
    const t = preparar();
    await t.servicio.registrar(dtoBase());
    expect(t.ubicaciones.validarLugarNacimiento).toHaveBeenCalledWith(
      'CO',
      '66',
      '66682',
    );
    expect(t.guardados[0]).toMatchObject({
      codigoPaisNacimiento: 'CO',
      codigoDepartamentoNacimiento: '66',
      codigoMunicipioNacimiento: '66682',
      direccionFacturacion: 'Calle 1 # 2-3',
    });
    expect(t.guardados[0]).not.toHaveProperty('lugarNacimiento');
  });

  it('un extranjero se guarda con departamento y municipio en null', async () => {
    const t = preparar();
    await t.servicio.registrar(
      dtoBase({
        paisNacimiento: 'ES',
        departamentoNacimiento: undefined,
        municipioNacimiento: undefined,
      }),
    );
    expect(t.guardados[0]).toMatchObject({
      codigoPaisNacimiento: 'ES',
      codigoDepartamentoNacimiento: null,
      codigoMunicipioNacimiento: null,
    });
  });

  it('si el lugar es inválido falla antes de consultar la unicidad y no crea nada', async () => {
    const t = preparar({ dni: true });
    const error400 = new ErrorApi(
      400,
      'VALIDACION',
      'Revisa los datos enviados.',
    );
    t.ubicaciones.validarLugarNacimiento.mockRejectedValueOnce(error400);
    await expect(t.servicio.registrar(dtoBase())).rejects.toBe(error400);
    expect(t.usuarios.query).not.toHaveBeenCalled();
    expect(t.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('crea el usuario CLIENTE ACTIVO con hash argon2id y el cliente con la suscripción', async () => {
    const t = preparar();
    const r = await t.servicio.registrar(dtoBase({ suscritoNoticias: true }));
    const [usuario, cliente] = t.guardados;
    expect(usuario).toMatchObject({
      tipo: 'CLIENTE',
      estado: 'ACTIVO',
      usuario: 'ana.p',
      correo: 'ana@correo.co',
      dni: '1234567890',
      generoOtro: null,
    });
    expect(usuario.contrasenaHash).toMatch(/^\$argon2id\$/);
    expect(usuario.contrasenaHash).not.toContain('Clave#Segura1');
    expect(usuario.fechaAceptacionDatos).toBeInstanceOf(Date);
    expect(t.manager.create).toHaveBeenCalledWith(Cliente, {
      idCliente: 'id-1',
      suscritoNoticias: true,
    });
    expect(cliente).toMatchObject({ suscritoNoticias: true });
    expect(t.manager.create).toHaveBeenCalledWith(Usuario, expect.anything());
    expect(r).toEqual({
      token: 'jwt',
      expiraEn: '2026-10-18T12:30:00Z',
      usuario: {
        id: 'id-1',
        usuario: 'ana.p',
        correo: 'ana@correo.co',
        tipo: 'CLIENTE',
        estado: 'ACTIVO',
        nombres: 'Ana María',
        apellidos: 'Pérez',
        imagenPerfil: null,
      },
      fotoGuardada: null,
    });
    expect(JSON.stringify(r)).not.toMatch(/hash|argon2/i);
  });

  it('la suscripción es falsa si no se indica', async () => {
    const t = preparar();
    await t.servicio.registrar(dtoBase({ suscritoNoticias: undefined }));
    expect(t.manager.create).toHaveBeenCalledWith(Cliente, {
      idCliente: 'id-1',
      suscritoNoticias: false,
    });
  });

  it('guarda genero_otro solo si el género es OTRO', async () => {
    const otro = preparar();
    await otro.servicio.registrar(
      dtoBase({ genero: Genero.OTRO, generoOtro: 'Fluido' }),
    );
    expect(otro.guardados[0]).toMatchObject({ generoOtro: 'Fluido' });

    const noOtro = preparar();
    await noOtro.servicio.registrar(dtoBase({ generoOtro: 'Ignorado' }));
    expect(noOtro.guardados[0]).toMatchObject({ generoOtro: null });
  });

  it('consulta la unicidad con parámetros, nunca concatenados', async () => {
    const t = preparar();
    await t.servicio.registrar(dtoBase());
    expect(t.usuarios.query).toHaveBeenCalledWith(expect.any(String), [
      'ana@correo.co',
      'ana.p',
      'CEDULA_CIUDADANIA',
      '1234567890',
    ]);
    const consulta = (t.usuarios.query.mock.calls[0] as unknown[])[0];
    expect(consulta).not.toContain('ana@correo.co');
  });

  it('informa todos los datos repetidos, nombrados por campo', async () => {
    const t = preparar({ dni: true, correo: true, usuario: true });
    const error = await capturar(t.servicio.registrar(dtoBase()));
    expect(error).toMatchObject({ estadoHttp: 409, codigo: 'DATO_REPETIDO' });
    expect(error.errores?.map((e) => e.campo)).toEqual([
      'dni',
      'correo',
      'usuario',
    ]);
    expect(t.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('informa solo el dato que se repite', async () => {
    const error = await capturar(
      preparar({ correo: true }).servicio.registrar(dtoBase()),
    );
    expect(error.errores).toEqual([
      { campo: 'correo', mensaje: 'Ese correo ya está registrado.' },
    ]);
  });

  it.each([
    ['uq_usuario_correo', 'correo'],
    ['uq_usuario_usuario', 'usuario'],
    ['uq_usuario_documento', 'dni'],
  ])(
    'traduce el error 23505 del índice %s a 409 (%s)',
    async (indice, campo) => {
      const t = preparar();
      t.dataSource.transaction.mockRejectedValue(
        new QueryFailedError('INSERT', [], {
          code: '23505',
          constraint: indice,
        } as unknown as Error),
      );
      const error = await capturar(t.servicio.registrar(dtoBase()));
      expect(error).toMatchObject({
        estadoHttp: 409,
        codigo: 'DATO_REPETIDO',
        errores: [{ campo }],
      });
    },
  );

  it('un error de la base que no es de unicidad se propaga', async () => {
    const t = preparar();
    t.dataSource.transaction.mockRejectedValue(new Error('caída'));
    await expect(t.servicio.registrar(dtoBase())).rejects.toThrow('caída');
  });

  it('una imagen inválida no crea la cuenta ni revisa la unicidad', async () => {
    const t = preparar();
    t.almacenamiento.validarImagenPerfil.mockImplementation(() => {
      throw new ErrorApi(400, 'ARCHIVO_INVALIDO', 'No es imagen.');
    });
    const error = await capturar(t.servicio.registrar(dtoBase(), IMAGEN));
    expect(error).toMatchObject({ codigo: 'ARCHIVO_INVALIDO' });
    expect(t.usuarios.query).not.toHaveBeenCalled();
    expect(t.dataSource.transaction).not.toHaveBeenCalled();
    expect(t.tokens.emitir).not.toHaveBeenCalled();
  });

  it('con imagen válida guarda la URL en la cuenta y fotoGuardada es true', async () => {
    const t = preparar();
    const r = await t.servicio.registrar(dtoBase(), IMAGEN);
    expect(t.usuarios.update).toHaveBeenCalledWith(
      { idUsuario: 'id-1' },
      { imagenPerfil: 'http://x/archivos/perfiles/a.png' },
    );
    expect(r.fotoGuardada).toBe(true);
    expect(r.usuario.imagenPerfil).toBe('http://x/archivos/perfiles/a.png');
  });

  it('si falla la subida, la cuenta queda creada, con token y fotoGuardada false', async () => {
    const t = preparar();
    t.almacenamiento.guardarImagenPerfil.mockRejectedValue(
      new Error('Supabase caído'),
    );
    const r = await t.servicio.registrar(dtoBase(), IMAGEN);
    expect(r.fotoGuardada).toBe(false);
    expect(r.usuario.imagenPerfil).toBeNull();
    expect(r.token).toBe('jwt');
    expect(t.dataSource.transaction).toHaveBeenCalled();
    expect(t.usuarios.update).not.toHaveBeenCalled();
  });

  it('si la subida salió bien pero no se pudo guardar la URL, borra el archivo', async () => {
    const t = preparar();
    t.usuarios.update.mockRejectedValue(new Error('caída'));
    const r = await t.servicio.registrar(dtoBase(), IMAGEN);
    expect(r.fotoGuardada).toBe(false);
    expect(t.almacenamiento.borrar).toHaveBeenCalledWith(
      'http://x/archivos/perfiles/a.png',
    );
  });

  it('el aviso de foto fallida no incluye datos personales', async () => {
    const t = preparar();
    t.almacenamiento.guardarImagenPerfil.mockRejectedValue(new Error('x'));
    await t.servicio.registrar(dtoBase(), IMAGEN);
    const avisos = (Logger.prototype.warn as jest.Mock).mock.calls.flat();
    expect(JSON.stringify(avisos)).not.toMatch(/ana|1234567890|Clave/);
  });

  it('sin aceptar el tratamiento de datos responde 400 y no crea nada', async () => {
    const t = preparar();
    const error = await capturar(
      t.servicio.registrar(dtoBase({ aceptaTratamientoDatos: false })),
    );
    expect(error).toMatchObject({
      estadoHttp: 400,
      codigo: 'VALIDACION',
      errores: [{ campo: 'aceptaTratamientoDatos' }],
    });
    expect(t.usuarios.query).not.toHaveBeenCalled();
  });
});
