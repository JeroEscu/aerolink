import * as argon2 from 'argon2';
import { QueryFailedError } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { Genero } from '../common/enums/genero.enum';
import { TipoDocumento } from '../common/enums/tipo-documento.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { UsuariosService } from '../usuarios/usuarios.service';
import {
  CompletarRegistroService,
  MENSAJE_IGUAL_A_TEMPORAL,
} from './completar-registro.service';
import { CompletarRegistroDto } from './dto/completar-registro.dto';

// argon2 real: con la máquina cargada supera los 5 s por defecto de Jest.
jest.setTimeout(20_000);

const ID = '0b0f3d4a-7e1c-4c43-9d57-1d3f0b9d6a11';
const TEMPORAL = 'Temp#Inicial12345';
const IMAGEN = { buffer: Buffer.from('png'), size: 3 };

function dtoBase(cambios: Partial<CompletarRegistroDto> = {}) {
  return {
    tipoDocumento: TipoDocumento.CEDULA_CIUDADANIA,
    dni: '1234567890',
    nombres: 'Ana María',
    apellidos: 'Pérez',
    fechaNacimiento: '1990-05-20',
    paisNacimiento: 'CO',
    departamentoNacimiento: '66',
    municipioNacimiento: '66682',
    genero: Genero.FEMENINO,
    usuario: 'ana.p',
    contrasena: 'Clave#Segura1',
    aceptaTratamientoDatos: true,
    ...cambios,
  };
}

function errorUnico(constraint: string): QueryFailedError {
  return new QueryFailedError('UPDATE', [], {
    code: '23505',
    constraint,
  } as unknown as Error);
}

/** Se calcula una sola vez: argon2 es lento y varias pruebas lo necesitan. */
const hashDeLaTemporal = argon2.hash(TEMPORAL, { type: argon2.argon2id });

interface Opciones {
  estado?: EstadoUsuario | null;
  repetidos?: { usuario?: boolean; dni?: boolean };
  /** Filas que devuelve el UPDATE de activación. */
  filasActivadas?: number;
  errorActivar?: Error;
  fallaFoto?: boolean;
}

async function preparar(opciones: Opciones = {}) {
  const orden: string[] = [];
  const consultas: { sql: string; parametros: unknown[] }[] = [];
  const hashTemporal = await hashDeLaTemporal;
  const dataSource = {
    query: jest.fn((sql: string, parametros: unknown[] = []) => {
      consultas.push({ sql, parametros });
      if (sql.includes('SELECT estado, contrasena_hash')) {
        orden.push('leer');
        return Promise.resolve(
          opciones.estado === null
            ? []
            : [
                {
                  estado: opciones.estado ?? EstadoUsuario.PENDIENTE_REGISTRO,
                  contrasena_hash: hashTemporal,
                },
              ],
        );
      }
      if (sql.includes('bool_or')) {
        orden.push('unicidad');
        return Promise.resolve([
          { usuario: false, dni: false, ...opciones.repetidos },
        ]);
      }
      if (sql.includes("estado = 'ACTIVO'")) {
        orden.push('activar');
        if (opciones.errorActivar) {
          return Promise.reject(opciones.errorActivar);
        }
        const filas =
          (opciones.filasActivadas ?? 1) === 0
            ? []
            : [
                {
                  id_usuario: ID,
                  tipo: TipoUsuario.ADMINISTRADOR,
                  usuario: 'ana.p',
                  correo: 'ana@correo.co',
                  estado: EstadoUsuario.ACTIVO,
                  nombres: 'Ana María',
                  apellidos: 'Pérez',
                  imagen_perfil: null,
                },
              ];
        return Promise.resolve([filas, filas.length]);
      }
      if (sql.includes('SET imagen_perfil')) {
        orden.push('guardar-foto');
        return Promise.resolve([[], 1]);
      }
      return Promise.resolve([]);
    }),
  };
  const almacenamiento = {
    validarImagenSubida: jest.fn(() => {
      orden.push('validar-imagen');
    }),
    guardarImagenPerfil: jest.fn(() => {
      orden.push('subir-imagen');
      return opciones.fallaFoto
        ? Promise.reject(new Error('almacenamiento caído'))
        : Promise.resolve({ url: 'http://x/archivos/perfiles/a.png' });
    }),
    borrar: jest.fn().mockResolvedValue(undefined),
  };
  const ubicaciones = {
    validarLugarNacimiento: jest.fn(() => {
      orden.push('lugar');
      return Promise.resolve();
    }),
  };
  const servicio = new CompletarRegistroService(
    dataSource as never,
    almacenamiento as never,
    new UsuariosService(undefined as never),
    ubicaciones as never,
  );
  return { servicio, orden, consultas, almacenamiento, ubicaciones };
}

describe('CompletarRegistroService (HU-7)', () => {
  it('sigue el orden: imagen, lectura, lugar, unicidad, activación y foto (§4.3)', async () => {
    const { servicio, orden } = await preparar();

    const respuesta = await servicio.completar(ID, dtoBase(), IMAGEN);

    expect(orden).toEqual([
      'validar-imagen',
      'leer',
      'lugar',
      'unicidad',
      'activar',
      'subir-imagen',
      'guardar-foto',
    ]);
    expect(respuesta.fotoGuardada).toBe(true);
    expect(respuesta.usuario).toMatchObject({
      id: ID,
      estado: EstadoUsuario.ACTIVO,
      usuario: 'ana.p',
      nombres: 'Ana María',
      imagenPerfil: 'http://x/archivos/perfiles/a.png',
    });
    expect(JSON.stringify(respuesta)).not.toContain('contrasena');
  });

  it('guarda la contraseña nueva con argon2id y la casilla ya viene validada (HU-7.2)', async () => {
    const { servicio, consultas } = await preparar();

    await servicio.completar(ID, dtoBase());

    const activar = consultas.find((c) => c.sql.includes("estado = 'ACTIVO'"))!;
    expect(activar.sql).toContain("estado = 'PENDIENTE_REGISTRO'");
    expect(activar.sql).toContain('fecha_aceptacion_datos = now()');
    const hash = activar.parametros[2] as string;
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await argon2.verify(hash, 'Clave#Segura1')).toBe(true);
    expect(activar.parametros[1]).toBe('ana.p');
  });

  it('guarda los códigos del lugar y deja la dirección en NULL', async () => {
    const { servicio, consultas, ubicaciones } = await preparar();
    await servicio.completar(ID, dtoBase());
    expect(ubicaciones.validarLugarNacimiento).toHaveBeenCalledWith(
      'CO',
      '66',
      '66682',
    );
    const activar = consultas.find((c) => c.sql.includes("estado = 'ACTIVO'"))!;
    expect(activar.sql).toContain('direccion_facturacion = NULL');
    expect(activar.sql).not.toContain('lugar_nacimiento');
    expect(activar.parametros.slice(8, 11)).toEqual(['CO', '66', '66682']);
  });

  it('un extranjero se guarda con departamento y municipio en null', async () => {
    const { servicio, consultas } = await preparar();
    await servicio.completar(
      ID,
      dtoBase({
        paisNacimiento: 'ES',
        departamentoNacimiento: undefined,
        municipioNacimiento: undefined,
      }),
    );
    const activar = consultas.find((c) => c.sql.includes("estado = 'ACTIVO'"))!;
    expect(activar.parametros.slice(8, 11)).toEqual(['ES', null, null]);
  });

  it('un lugar inválido falla antes de la unicidad y de activar: la cuenta sigue pendiente', async () => {
    const { servicio, consultas, ubicaciones, orden } = await preparar();
    const error400 = new ErrorApi(
      400,
      CODIGOS_ERROR.VALIDACION,
      'Revisa los datos enviados.',
    );
    ubicaciones.validarLugarNacimiento.mockRejectedValueOnce(error400);
    await expect(servicio.completar(ID, dtoBase())).rejects.toBe(error400);
    expect(consultas.some((c) => c.sql.includes("estado = 'ACTIVO'"))).toBe(
      false,
    );
    expect(orden).not.toContain('unicidad');
  });

  it('sin imagen, fotoGuardada es null y no toca el almacenamiento', async () => {
    const { servicio, almacenamiento } = await preparar();
    const respuesta = await servicio.completar(ID, dtoBase());
    expect(respuesta.fotoGuardada).toBeNull();
    expect(almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
  });

  it('guarda genero_otro solo cuando el género es OTRO', async () => {
    const a = await preparar();
    await a.servicio.completar(
      ID,
      dtoBase({ genero: Genero.FEMENINO, generoOtro: 'x' }),
    );
    const sinOtro = a.consultas.find((c) =>
      c.sql.includes("estado = 'ACTIVO'"),
    )!;
    expect(sinOtro.parametros[12]).toBeNull();

    const b = await preparar();
    await b.servicio.completar(
      ID,
      dtoBase({ genero: Genero.OTRO, generoOtro: 'No binario' }),
    );
    const conOtro = b.consultas.find((c) =>
      c.sql.includes("estado = 'ACTIVO'"),
    )!;
    expect(conOtro.parametros[12]).toBe('No binario');
  });

  it('responde 400 si la contraseña es igual a la temporal y no guarda nada (HU-7.4)', async () => {
    const { servicio, orden } = await preparar();

    await expect(
      servicio.completar(ID, dtoBase({ contrasena: TEMPORAL })),
    ).rejects.toMatchObject({
      estadoHttp: 400,
      codigo: CODIGOS_ERROR.VALIDACION,
      errores: [{ campo: 'contrasena', mensaje: MENSAJE_IGUAL_A_TEMPORAL }],
    });
    expect(orden).toEqual(['leer']);
  });

  it('responde 409 por usuario y/o documento de otro administrador (HU-7.3)', async () => {
    const { servicio, orden } = await preparar({
      repetidos: { usuario: true, dni: true },
    });

    await expect(servicio.completar(ID, dtoBase())).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: CODIGOS_ERROR.DATO_REPETIDO,
      errores: [
        {
          campo: 'dni',
          mensaje: 'Ya existe un administrador registrado con ese documento.',
        },
        { campo: 'usuario', mensaje: 'Ese usuario ya está en uso.' },
      ],
    });
    expect(orden).not.toContain('activar');
  });

  it('la consulta de repetidos excluye a la propia cuenta y compara el documento solo entre administradores', async () => {
    const { servicio, consultas } = await preparar();
    await servicio.completar(ID, dtoBase());
    const unicidad = consultas.find((c) => c.sql.includes('bool_or'))!;
    expect(unicidad.sql).toContain('id_usuario <> $1');
    expect(unicidad.sql).toContain("tipo = 'ADMINISTRADOR'");
    expect(unicidad.sql).toContain('lower(usuario) = $2');
    expect(unicidad.parametros).toEqual([
      ID,
      'ana.p',
      TipoDocumento.CEDULA_CIUDADANIA,
      '1234567890',
    ]);
  });

  it.each([
    ['uq_usuario_usuario', 'usuario'],
    ['uq_usuario_documento', 'dni'],
  ])(
    'traduce el 23505 de %s (carrera) a 409 en el campo %s',
    async (indice, campo) => {
      const { servicio } = await preparar({ errorActivar: errorUnico(indice) });

      await expect(servicio.completar(ID, dtoBase())).rejects.toMatchObject({
        estadoHttp: 409,
        codigo: CODIGOS_ERROR.DATO_REPETIDO,
        errores: [{ campo }],
      });
    },
  );

  it('responde 409 por doble envío (cero filas actualizadas)', async () => {
    const { servicio } = await preparar({ filasActivadas: 0 });
    await expect(servicio.completar(ID, dtoBase())).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: CODIGOS_ERROR.CONFLICTO,
    });
  });

  it('responde 409 si la cuenta ya no está pendiente, sin llegar a comprobar nada más (HU-7.7)', async () => {
    const { servicio, orden } = await preparar({
      estado: EstadoUsuario.ACTIVO,
    });
    await expect(servicio.completar(ID, dtoBase())).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: CODIGOS_ERROR.CONFLICTO,
    });
    expect(orden).toEqual(['leer']);
  });

  it('responde 409 si la cuenta no existe o está eliminada', async () => {
    const { servicio } = await preparar({ estado: null });
    await expect(servicio.completar(ID, dtoBase())).rejects.toBeInstanceOf(
      ErrorApi,
    );
  });

  it('una imagen inválida se rechaza antes de leer o guardar nada (HU-7.6)', async () => {
    const { servicio, almacenamiento, orden } = await preparar();
    almacenamiento.validarImagenSubida.mockImplementation(() => {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.ARCHIVO_INVALIDO,
        'La imagen debe ser JPG, PNG o WebP.',
      );
    });
    await expect(
      servicio.completar(ID, dtoBase(), IMAGEN),
    ).rejects.toMatchObject({ codigo: CODIGOS_ERROR.ARCHIVO_INVALIDO });
    expect(orden).toEqual([]);
  });

  it('si la foto falla, la cuenta queda activa y fotoGuardada es false (HU-7.6)', async () => {
    const { servicio, orden } = await preparar({ fallaFoto: true });

    const respuesta = await servicio.completar(ID, dtoBase(), IMAGEN);

    expect(orden).toContain('activar');
    expect(respuesta.fotoGuardada).toBe(false);
    expect(respuesta.usuario.estado).toBe(EstadoUsuario.ACTIVO);
    expect(respuesta.usuario.imagenPerfil).toBeNull();
  });
});
