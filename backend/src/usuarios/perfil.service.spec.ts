import { Logger } from '@nestjs/common';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { Genero } from '../common/enums/genero.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { ErrorApi } from '../common/errores/error-api';
import { EditarPerfilDto } from './dto/editar-perfil.dto';
import { Cliente } from './entities/cliente.entity';
import { Usuario } from './entities/usuario.entity';
import { PerfilService } from './perfil.service';

const ACTUAL = {
  id: 'id-1',
  tipo: TipoUsuario.CLIENTE,
  estado: EstadoUsuario.ACTIVO,
};
const IMAGEN = { buffer: Buffer.from('png'), size: 3 };
const URL_ANTERIOR = 'http://x/archivos/perfiles/vieja.png';
const URL_NUEVA = 'http://x/archivos/perfiles/nueva.png';

function dtoBase(cambios: Partial<EditarPerfilDto> = {}): EditarPerfilDto {
  return {
    nombres: 'Ana María',
    apellidos: 'Pérez',
    direccionFacturacion: 'Calle 1 # 2-3',
    genero: Genero.FEMENINO,
    ...cambios,
  };
}

function entidad(cambios: Partial<Usuario> = {}): Usuario {
  return {
    idUsuario: 'id-1',
    tipo: TipoUsuario.CLIENTE,
    usuario: 'ana.p',
    correo: 'ana@correo.co',
    nombres: 'Ana',
    apellidos: 'Pérez',
    imagenPerfil: URL_ANTERIOR,
    tipoDocumento: 'CEDULA_CIUDADANIA',
    dni: '123',
    fechaNacimiento: '1990-05-20',
    codigoPaisNacimiento: 'CO',
    codigoDepartamentoNacimiento: '66',
    codigoMunicipioNacimiento: '66682',
    direccionFacturacion: 'Calle 1 # 2-3',
    genero: Genero.FEMENINO,
    generoOtro: null,
    ...cambios,
  } as Usuario;
}

function preparar(opciones: { usuario?: Usuario; esCliente?: boolean } = {}) {
  const orden: string[] = [];
  const manager = {
    update: jest.fn<Promise<void>, [unknown, unknown, Record<string, unknown>]>(
      () => {
        orden.push('update');
        return Promise.resolve();
      },
    ),
  };
  const dataSource = {
    transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) => {
      orden.push('transaccion');
      return cb(manager);
    }),
  };
  const usuarios = {
    findOne: jest.fn(() => {
      orden.push('leer');
      return Promise.resolve(opciones.usuario ?? entidad());
    }),
    query: jest.fn(),
  };
  const clientes = {
    findOne: jest.fn(() =>
      Promise.resolve(
        opciones.esCliente === false ? null : { suscritoNoticias: true },
      ),
    ),
  };
  const almacenamiento = {
    validarImagenSubida: jest.fn(() => {
      orden.push('validar-imagen');
    }),
    guardarImagenPerfil: jest.fn(() => {
      orden.push('subir');
      return Promise.resolve({ url: URL_NUEVA });
    }),
    borrar: jest.fn((url: string) => {
      orden.push(`borrar:${url}`);
      return Promise.resolve();
    }),
  };
  const servicio = new PerfilService(
    usuarios as never,
    clientes as never,
    dataSource as never,
    almacenamiento as never,
  );
  return { servicio, manager, dataSource, usuarios, almacenamiento, orden };
}

async function capturar(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error.');
}

/** Campos que se pasaron al UPDATE de usuario. */
function cambiosAplicados(t: ReturnType<typeof preparar>) {
  return t.manager.update.mock.calls[0][2];
}

describe('PerfilService', () => {
  let avisos: jest.SpyInstance;

  beforeEach(() => {
    avisos = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  describe('obtener', () => {
    it('devuelve el perfil sin hash y con la suscripción del cliente', async () => {
      const t = preparar();
      const perfil = await t.servicio.obtener('id-1');
      expect(perfil).toEqual({
        tipoDocumento: 'CEDULA_CIUDADANIA',
        dni: '123',
        nombres: 'Ana',
        apellidos: 'Pérez',
        fechaNacimiento: '1990-05-20',
        direccionFacturacion: 'Calle 1 # 2-3',
        genero: 'FEMENINO',
        generoOtro: null,
        correo: 'ana@correo.co',
        usuario: 'ana.p',
        imagenPerfil: URL_ANTERIOR,
        suscritoNoticias: true,
      });
      expect(JSON.stringify(perfil)).not.toMatch(/hash|argon2/i);
    });

    it('la suscripción es null en una cuenta sin fila de cliente', async () => {
      const t = preparar({ esCliente: false });
      expect((await t.servicio.obtener('id-1')).suscritoNoticias).toBeNull();
    });
  });

  describe('editar', () => {
    it('sigue el orden: validar imagen, leer, subir, transacción, borrar anterior', async () => {
      const t = preparar();
      await t.servicio.editar(ACTUAL, dtoBase(), IMAGEN);
      expect(t.orden.slice(0, 6)).toEqual([
        'validar-imagen',
        'leer',
        'subir',
        'transaccion',
        'update',
        `borrar:${URL_ANTERIOR}`,
      ]);
      expect(cambiosAplicados(t)).toMatchObject({ imagenPerfil: URL_NUEVA });
    });

    it('guarda los campos editables y no toca la imagen si no llega nada', async () => {
      const t = preparar();
      await t.servicio.editar(ACTUAL, dtoBase());
      const cambios = cambiosAplicados(t);
      expect(cambios).toMatchObject({
        nombres: 'Ana María',
        apellidos: 'Pérez',
        direccionFacturacion: 'Calle 1 # 2-3',
      });
      expect(cambios).not.toHaveProperty('imagenPerfil');
      expect(cambios).not.toHaveProperty('correo');
      expect(cambios).not.toHaveProperty('lugarNacimiento');
      expect(t.almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
      expect(t.almacenamiento.borrar).not.toHaveBeenCalled();
    });

    it('el correo presente, igual o distinto, responde 400 en correo y no escribe nada', async () => {
      for (const correo of ['ana@correo.co', 'otro@correo.co', null]) {
        const t = preparar();
        const error = await capturar(
          t.servicio.editar(
            ACTUAL,
            dtoBase({ correo: correo as unknown as string }),
            IMAGEN,
          ),
        );
        expect(error.estadoHttp).toBe(400);
        expect(error.codigo).toBe('VALIDACION');
        expect(error.errores).toEqual([
          { campo: 'correo', mensaje: 'El correo no se puede modificar.' },
        ]);
        expect(t.almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
        expect(t.dataSource.transaction).not.toHaveBeenCalled();
      }
    });

    it('un cliente sin dirección responde 400 con el mensaje de formato', async () => {
      const t = preparar();
      const error = await capturar(
        t.servicio.editar(ACTUAL, dtoBase({ direccionFacturacion: undefined })),
      );
      expect(error.estadoHttp).toBe(400);
      expect(error.errores).toEqual([
        {
          campo: 'direccionFacturacion',
          mensaje:
            'La dirección de facturación debe tener de 5 a 150 caracteres.',
        },
      ]);
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('un administrador con dirección responde 400 y no escribe nada', async () => {
      const t = preparar();
      const error = await capturar(
        t.servicio.editar(
          { ...ACTUAL, tipo: TipoUsuario.ADMINISTRADOR },
          dtoBase(),
          IMAGEN,
        ),
      );
      expect(error.estadoHttp).toBe(400);
      expect(error.errores).toEqual([
        {
          campo: 'direccionFacturacion',
          mensaje: 'Los administradores no tienen dirección de facturación.',
        },
      ]);
      expect(t.almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('un administrador sin dirección guarda y no toca direccion_facturacion', async () => {
      const t = preparar({
        usuario: entidad({
          tipo: TipoUsuario.ADMINISTRADOR,
          direccionFacturacion: null,
        }),
        esCliente: false,
      });
      await t.servicio.editar(
        { ...ACTUAL, tipo: TipoUsuario.ADMINISTRADOR },
        dtoBase({ direccionFacturacion: undefined }),
      );
      expect(cambiosAplicados(t)).not.toHaveProperty('direccionFacturacion');
      expect(cambiosAplicados(t)).toMatchObject({ nombres: 'Ana María' });
    });

    it('guarda genero_otro solo si el género es OTRO', async () => {
      const otro = preparar();
      await otro.servicio.editar(
        ACTUAL,
        dtoBase({ genero: Genero.OTRO, generoOtro: 'Fluido' }),
      );
      expect(cambiosAplicados(otro)).toMatchObject({ generoOtro: 'Fluido' });

      const noOtro = preparar();
      await noOtro.servicio.editar(ACTUAL, dtoBase({ generoOtro: 'Ignorado' }));
      expect(cambiosAplicados(noOtro)).toMatchObject({ generoOtro: null });
    });

    it('imagen junto con quitarImagen responde 400 y no escribe nada', async () => {
      const t = preparar();
      const error = await capturar(
        t.servicio.editar(ACTUAL, dtoBase({ quitarImagen: true }), IMAGEN),
      );
      expect(error.estadoHttp).toBe(400);
      expect(error.codigo).toBe('VALIDACION');
      expect(t.almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('una imagen inválida no escribe nada', async () => {
      const t = preparar();
      t.almacenamiento.validarImagenSubida.mockImplementationOnce(() => {
        throw new ErrorApi(400, 'ARCHIVO_INVALIDO', 'Imagen inválida.');
      });
      const error = await capturar(
        t.servicio.editar(ACTUAL, dtoBase(), IMAGEN),
      );
      expect(error.codigo).toBe('ARCHIVO_INVALIDO');
      expect(t.almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('un fallo de la subida responde 503 sin escribir en la base', async () => {
      const t = preparar();
      t.almacenamiento.guardarImagenPerfil.mockRejectedValueOnce(
        new Error('red caída'),
      );
      const error = await capturar(
        t.servicio.editar(ACTUAL, dtoBase(), IMAGEN),
      );
      expect(error.estadoHttp).toBe(503);
      expect(error.codigo).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
      expect(error.message).toBe(
        'No pudimos guardar la imagen. Inténtalo de nuevo.',
      );
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
      expect(t.almacenamiento.borrar).not.toHaveBeenCalled();
    });

    it('si la transacción falla se borra la imagen nueva y se conserva la anterior', async () => {
      const t = preparar();
      t.manager.update.mockRejectedValueOnce(new Error('base caída'));
      await expect(
        t.servicio.editar(ACTUAL, dtoBase(), IMAGEN),
      ).rejects.toThrow('base caída');
      expect(t.almacenamiento.borrar).toHaveBeenCalledTimes(1);
      expect(t.almacenamiento.borrar).toHaveBeenCalledWith(URL_NUEVA);
    });

    it('si el borrado del archivo anterior falla, el cambio se mantiene', async () => {
      const t = preparar();
      t.almacenamiento.borrar.mockRejectedValueOnce(new Error('sin permiso'));
      const perfil = await t.servicio.editar(ACTUAL, dtoBase(), IMAGEN);
      expect(perfil.nombres).toBe('Ana');
      expect(avisos).toHaveBeenCalled();
    });

    it('quitarImagen deja imagen_perfil en NULL y borra el archivo', async () => {
      const t = preparar();
      await t.servicio.editar(ACTUAL, dtoBase({ quitarImagen: true }));
      expect(cambiosAplicados(t)).toMatchObject({ imagenPerfil: null });
      expect(t.almacenamiento.borrar).toHaveBeenCalledWith(URL_ANTERIOR);
    });

    it('sin imagen anterior no intenta borrar nada', async () => {
      const t = preparar({ usuario: entidad({ imagenPerfil: null }) });
      await t.servicio.editar(ACTUAL, dtoBase(), IMAGEN);
      expect(t.almacenamiento.borrar).not.toHaveBeenCalled();
    });
  });

  describe('suscripción a noticias (HU-5)', () => {
    const ADMIN = { ...ACTUAL, tipo: TipoUsuario.ADMINISTRADOR };

    it('un cliente actualiza cliente.suscrito_noticias en la misma transacción', async () => {
      const t = preparar();
      await t.servicio.editar(ACTUAL, dtoBase({ suscritoNoticias: false }));
      expect(t.dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(t.manager.update).toHaveBeenCalledTimes(2);
      expect(t.manager.update).toHaveBeenLastCalledWith(
        Cliente,
        { idCliente: 'id-1' },
        { suscritoNoticias: false },
      );
    });

    it('sin suscritoNoticias no toca la tabla cliente', async () => {
      const t = preparar();
      await t.servicio.editar(ACTUAL, dtoBase());
      expect(t.manager.update).toHaveBeenCalledTimes(1);
    });

    it('un administrador que la envía recibe 400 y no se escribe nada', async () => {
      const t = preparar();
      const error = await capturar(
        t.servicio.editar(
          ADMIN,
          dtoBase({ direccionFacturacion: undefined, suscritoNoticias: true }),
          IMAGEN,
        ),
      );
      expect(error.estadoHttp).toBe(400);
      expect(error.errores).toEqual([
        {
          campo: 'suscritoNoticias',
          mensaje: 'Solo los clientes pueden suscribirse a noticias.',
        },
      ]);
      expect(t.almacenamiento.guardarImagenPerfil).not.toHaveBeenCalled();
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('si falla el UPDATE de usuario no se actualiza la suscripción', async () => {
      const t = preparar();
      t.manager.update.mockRejectedValueOnce(new Error('base caída'));
      await capturar(
        t.servicio.editar(ACTUAL, dtoBase({ suscritoNoticias: true })),
      );
      expect(t.manager.update).toHaveBeenCalledTimes(1);
    });
  });
});
