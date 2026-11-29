import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { ErrorApi } from '../common/errores/error-api';
import { generarHash } from '../common/seguridad/contrasenas';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { InicioSesionService } from './inicio-sesion.service';

const CONTRASENA = 'Clave#Segura1';

let hash: string;

beforeAll(async () => {
  hash = await generarHash(CONTRASENA);
});

function cuentaBase(cambios: Partial<Usuario> = {}): Usuario {
  return {
    idUsuario: 'id-1',
    tipo: TipoUsuario.CLIENTE,
    usuario: 'ana.p',
    correo: 'ana@correo.co',
    contrasenaHash: hash,
    estado: EstadoUsuario.ACTIVO,
    intentosFallidos: 0,
    eliminado: false,
    ...cambios,
  } as Usuario;
}

/** `estadoTrasSumar`: lo que devuelve el UPDATE ... RETURNING (vacío si no aplicó). */
function preparar(cuenta: Usuario | null, estadoTrasSumar?: string) {
  const consulta = {
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(cuenta),
  };
  const usuarios = {
    createQueryBuilder: jest.fn(() => consulta),
    // PostgreSQL devuelve [filas, cantidad] en un UPDATE.
    query: jest
      .fn()
      .mockResolvedValue(
        estadoTrasSumar ? [[{ estado: estadoTrasSumar }], 1] : [[], 0],
      ),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const tokens = {
    emitir: jest.fn().mockResolvedValue({
      token: 'jwt',
      expiraEn: '2026-10-18T12:30:00.000Z',
    }),
  };
  // Repositorio aparte: así se ve la escritura de la actividad (RC4) sin mezclarla con el bloqueo.
  const repoActividad = { query: jest.fn().mockResolvedValue([[], 1]) };
  const servicio = new InicioSesionService(
    usuarios as never,
    tokens as never,
    new UsuariosService(repoActividad as never),
  );
  return { servicio, consulta, usuarios, tokens, repoActividad };
}

async function falla(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Debía fallar');
}

const entrar = (identificador: string, contrasena = CONTRASENA) => ({
  identificador,
  contrasena,
});

describe('InicioSesionService', () => {
  describe('identificador', () => {
    it('con arroba busca por correo, sin distinguir mayúsculas', async () => {
      const { servicio, consulta } = preparar(cuentaBase());
      await servicio.iniciarSesion(entrar(' Ana@Correo.CO '));
      expect(consulta.where).toHaveBeenCalledWith(
        'lower(u.correo) = :identificador',
        { identificador: 'ana@correo.co' },
      );
    });

    it('sin arroba busca por usuario', async () => {
      const { servicio, consulta } = preparar(cuentaBase());
      await servicio.iniciarSesion(entrar('ANA.P'));
      expect(consulta.where).toHaveBeenCalledWith(
        'lower(u.usuario) = :identificador',
        { identificador: 'ana.p' },
      );
    });

    it('root entra con su correo', async () => {
      const root = cuentaBase({
        tipo: TipoUsuario.ROOT,
        usuario: 'root',
        correo: 'root@aerolink.co',
      });
      const { servicio } = preparar(root);
      const r = await servicio.iniciarSesion(entrar('root@aerolink.co'));
      expect(r.usuario.tipo).toBe(TipoUsuario.ROOT);
    });

    it('el administrador pendiente entra con su usuario adm_…', async () => {
      const pendiente = cuentaBase({
        tipo: TipoUsuario.ADMINISTRADOR,
        usuario: 'adm_00000001',
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
      });
      const { servicio, consulta } = preparar(pendiente);
      const r = await servicio.iniciarSesion(entrar('adm_00000001'));
      expect(consulta.where).toHaveBeenCalledWith(
        'lower(u.usuario) = :identificador',
        { identificador: 'adm_00000001' },
      );
      expect(r.token).toBe('jwt');
      expect(r.usuario.estado).toBe(EstadoUsuario.PENDIENTE_REGISTRO);
    });
  });

  describe('cuenta inexistente', () => {
    it('responde USUARIO_NO_EXISTE y no suma intento', async () => {
      const { servicio, usuarios } = preparar(null);
      const error = await falla(servicio.iniciarSesion(entrar('nadie')));
      expect(error).toMatchObject({
        codigo: 'USUARIO_NO_EXISTE',
        message: 'No existe una cuenta con ese usuario o correo.',
      });
      expect(usuarios.query).not.toHaveBeenCalled();
    });
  });

  describe('contraseña incorrecta', () => {
    it('ACTIVO: suma el intento y responde CONTRASENA_INCORRECTA', async () => {
      const { servicio, usuarios } = preparar(cuentaBase(), 'ACTIVO');
      const error = await falla(
        servicio.iniciarSesion(entrar('ana.p', 'Otra#Clave9')),
      );
      expect(error).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
        message: 'La contraseña es incorrecta. Inténtalo de nuevo.',
      });
      expect(usuarios.query).toHaveBeenCalledWith(
        expect.stringContaining('intentos_fallidos + 1'),
        ['id-1', 3],
      );
    });

    it('el tercer intento bloquea y responde CUENTA_BLOQUEADA', async () => {
      const { servicio } = preparar(
        cuentaBase({ intentosFallidos: 2 }),
        'BLOQUEADO',
      );
      const error = await falla(
        servicio.iniciarSesion(entrar('ana.p', 'Otra#Clave9')),
      );
      expect(error).toMatchObject({ codigo: 'CUENTA_BLOQUEADA' });
    });

    it('aplica también a root', async () => {
      const { servicio, usuarios } = preparar(
        cuentaBase({ tipo: TipoUsuario.ROOT, intentosFallidos: 2 }),
        'BLOQUEADO',
      );
      const error = await falla(
        servicio.iniciarSesion(entrar('ana.p', 'Otra#Clave9')),
      );
      expect(error).toMatchObject({ codigo: 'CUENTA_BLOQUEADA' });
      expect(usuarios.query).toHaveBeenCalledTimes(1);
    });

    it.each([
      EstadoUsuario.BLOQUEADO,
      EstadoUsuario.DESACTIVADO,
      EstadoUsuario.PENDIENTE_REGISTRO,
    ])('%s: mismo mensaje y no suma intento', async (estado) => {
      const { servicio, usuarios } = preparar(cuentaBase({ estado }));
      const error = await falla(
        servicio.iniciarSesion(entrar('ana.p', 'Otra#Clave9')),
      );
      expect(error).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
      });
      expect(usuarios.query).not.toHaveBeenCalled();
    });

    it('eliminada: mismo mensaje y no suma intento', async () => {
      const { servicio, usuarios } = preparar(cuentaBase({ eliminado: true }));
      const error = await falla(
        servicio.iniciarSesion(entrar('ana.p', 'Otra#Clave9')),
      );
      expect(error).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
      });
      expect(usuarios.query).not.toHaveBeenCalled();
    });

    it('si el UPDATE no aplicó (otra petición cambió el estado) no bloquea', async () => {
      const { servicio } = preparar(cuentaBase());
      const error = await falla(
        servicio.iniciarSesion(entrar('ana.p', 'Otra#Clave9')),
      );
      expect(error).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
      });
    });
  });

  describe('contraseña correcta', () => {
    it('BLOQUEADO: CUENTA_BLOQUEADA, sin token', async () => {
      const { servicio, tokens } = preparar(
        cuentaBase({ estado: EstadoUsuario.BLOQUEADO }),
      );
      const error = await falla(servicio.iniciarSesion(entrar('ana.p')));
      expect(error).toMatchObject({
        codigo: 'CUENTA_BLOQUEADA',
        message:
          'Tu cuenta está bloqueada. Recupera tu contraseña para volver a entrar.',
      });
      expect(tokens.emitir).not.toHaveBeenCalled();
    });

    it('DESACTIVADO: CUENTA_NO_DISPONIBLE', async () => {
      const { servicio } = preparar(
        cuentaBase({ estado: EstadoUsuario.DESACTIVADO }),
      );
      const error = await falla(servicio.iniciarSesion(entrar('ana.p')));
      expect(error).toMatchObject({
        codigo: 'CUENTA_NO_DISPONIBLE',
        message: 'Esta cuenta no está disponible.',
      });
    });

    it('eliminada: CUENTA_NO_DISPONIBLE', async () => {
      const { servicio } = preparar(cuentaBase({ eliminado: true }));
      const error = await falla(servicio.iniciarSesion(entrar('ana.p')));
      expect(error).toMatchObject({
        codigo: 'CUENTA_NO_DISPONIBLE',
      });
    });

    it('ACTIVO: emite el token y devuelve el usuario sin el hash', async () => {
      const { servicio, tokens } = preparar(cuentaBase());
      const r = await servicio.iniciarSesion(entrar('ana.p'));
      expect(tokens.emitir).toHaveBeenCalledWith('id-1');
      expect(r).toEqual({
        token: 'jwt',
        expiraEn: '2026-10-18T12:30:00.000Z',
        usuario: {
          id: 'id-1',
          usuario: 'ana.p',
          correo: 'ana@correo.co',
          tipo: TipoUsuario.CLIENTE,
          estado: EstadoUsuario.ACTIVO,
          nombres: null,
          apellidos: null,
          imagenPerfil: null,
        },
      });
      expect(JSON.stringify(r)).not.toContain('argon2');
    });

    it('reinicia los intentos a 0 si había alguno', async () => {
      const { servicio, usuarios } = preparar(
        cuentaBase({ intentosFallidos: 2 }),
      );
      await servicio.iniciarSesion(entrar('ana.p'));
      expect(usuarios.update).toHaveBeenCalledWith(
        { idUsuario: 'id-1' },
        { intentosFallidos: 0 },
      );
    });

    it('sin intentos previos no escribe en la base', async () => {
      const { servicio, usuarios } = preparar(cuentaBase());
      await servicio.iniciarSesion(entrar('ana.p'));
      expect(usuarios.update).not.toHaveBeenCalled();
    });
  });

  describe('actividad (RC4)', () => {
    const SQL_ACTIVIDAD: unknown = expect.stringContaining(
      'fecha_ultima_actividad',
    );

    it('un inicio de sesión correcto registra la actividad', async () => {
      const { servicio, repoActividad } = preparar(cuentaBase());
      await servicio.iniciarSesion(entrar('ana.p'));
      expect(repoActividad.query).toHaveBeenCalledTimes(1);
      expect(repoActividad.query).toHaveBeenCalledWith(SQL_ACTIVIDAD, ['id-1']);
    });

    it('contraseña incorrecta, usuario inexistente o cuenta bloqueada no la registran', async () => {
      const a = preparar(cuentaBase(), 'ACTIVO');
      await falla(a.servicio.iniciarSesion(entrar('ana.p', 'mala')));
      const b = preparar(null);
      await falla(b.servicio.iniciarSesion(entrar('nadie')));
      const c = preparar(cuentaBase({ estado: EstadoUsuario.BLOQUEADO }));
      await falla(c.servicio.iniciarSesion(entrar('ana.p')));
      for (const { repoActividad } of [a, b, c]) {
        expect(repoActividad.query).not.toHaveBeenCalled();
      }
    });

    it('renovar registra la actividad y emite el token nuevo', async () => {
      const { servicio, repoActividad, tokens } = preparar(cuentaBase());
      const r = await servicio.renovar('id-1');
      expect(repoActividad.query).toHaveBeenCalledWith(SQL_ACTIVIDAD, ['id-1']);
      expect(tokens.emitir).toHaveBeenCalledWith('id-1');
      expect(r.token).toBe('jwt');
    });
  });
});
