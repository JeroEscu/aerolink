import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CaptchaService } from '../src/captcha/captcha.service';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { CONTRASENA_PRUEBA, crearCuenta } from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';

interface Sesion {
  token: string;
  expiraEn: string;
  usuario: Record<string, unknown>;
}

interface FilaCuenta {
  intentos_fallidos: number;
  estado: string;
}

describe('Inicio de sesión (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  const verificarCaptcha = jest.fn<Promise<boolean>, [string]>();

  beforeAll(async () => {
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: verificarCaptcha }),
    );
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
    verificarCaptcha.mockReset();
    verificarCaptcha.mockImplementation((token) =>
      Promise.resolve(token === 'valido'),
    );
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  const entrar = (
    identificador: string,
    contrasena: string = CONTRASENA_PRUEBA,
    captcha: string | null = 'valido',
  ) => {
    const peticion = request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .send({ identificador, contrasena });
    return captcha === null
      ? peticion
      : peticion.set('X-Turnstile-Token', captcha);
  };

  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;
  const sesion = (r: { body: unknown }) => r.body as Sesion;

  async function leer(id: string): Promise<FilaCuenta> {
    const filas: FilaCuenta[] = await dataSource.query(
      `SELECT intentos_fallidos, estado FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    return filas[0];
  }

  describe('HU-2.1: entrada con usuario o correo', () => {
    it('cliente con su usuario y con su correo, sin distinguir mayúsculas', async () => {
      const c = await crearCuenta(dataSource, {
        usuario: 'ana.p',
        correo: 'ana@correo.co',
      });
      const porUsuario = await entrar('ANA.P').expect(200);
      expect(sesion(porUsuario).usuario).toMatchObject({
        id: c.id,
        tipo: 'CLIENTE',
        estado: 'ACTIVO',
      });
      const porCorreo = await entrar(' Ana@Correo.CO ').expect(200);
      expect(sesion(porCorreo).usuario.id).toBe(c.id);
    });

    it('el token dura 30 minutos y expiraEn es ISO 8601 UTC', async () => {
      await crearCuenta(dataSource, { usuario: 'ana.p' });
      const antes = Date.now();
      const r = await entrar('ana.p').expect(200);
      const { token, expiraEn } = sesion(r);
      expect(token.split('.')).toHaveLength(3);
      expect(expiraEn).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
      const dura = new Date(expiraEn).getTime() - antes;
      expect(dura).toBeGreaterThan(29 * 60_000);
      expect(dura).toBeLessThan(31 * 60_000);
    });

    it('el token sirve en una ruta protegida', async () => {
      const c = await crearCuenta(dataSource, { usuario: 'ana.p' });
      const r = await entrar('ana.p').expect(200);
      const yo = await request(app.getHttpServer())
        .get('/api/usuarios/yo')
        .set('Authorization', `Bearer ${sesion(r).token}`)
        .expect(200);
      expect((yo.body as { id: string }).id).toBe(c.id);
    });

    it('root entra con su correo y con su usuario', async () => {
      const root = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ROOT,
        correo: 'root@aerolink.co',
      });
      const r = await entrar('root@aerolink.co').expect(200);
      expect(sesion(r).usuario).toMatchObject({ id: root.id, tipo: 'ROOT' });
      await entrar('root').expect(200);
    });

    it('administrador activo entra con usuario y con correo', async () => {
      const a = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        usuario: 'admin.uno',
        correo: 'admin@correo.co',
        dni: '55555555',
      });
      const r = await entrar('admin@correo.co').expect(200);
      expect(sesion(r).usuario).toMatchObject({
        id: a.id,
        tipo: 'ADMINISTRADOR',
      });
      await entrar('admin.uno').expect(200);
    });

    it('administrador pendiente entra con su usuario adm_… y con su correo; el usuario provisional no sale', async () => {
      const p = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
        correo: 'nuevo@correo.co',
      });
      expect(p.usuario).toMatch(/^adm_/);
      const porUsuario = await entrar(p.usuario).expect(200);
      expect(sesion(porUsuario).usuario).toMatchObject({
        id: p.id,
        usuario: null,
        estado: 'PENDIENTE_REGISTRO',
      });
      await entrar('nuevo@correo.co').expect(200);
    });

    it('la respuesta no trae el hash de la contraseña', async () => {
      await crearCuenta(dataSource, { usuario: 'ana.p' });
      const r = await entrar('ana.p').expect(200);
      expect(JSON.stringify(r.body)).not.toMatch(/argon2|hash/i);
    });
  });

  describe('HU-2.2: CAPTCHA', () => {
    it.each([
      ['ausente', null],
      ['rechazado', 'malo'],
    ])('%s: 400 CAPTCHA_INVALIDO y no suma intento', async (_n, captcha) => {
      const c = await crearCuenta(dataSource, { usuario: 'ana.p' });
      const r = await entrar('ana.p', 'Otra#Clave9', captcha).expect(400);
      expect(cuerpo(r).codigo).toBe('CAPTCHA_INVALIDO');
      expect((await leer(c.id)).intentos_fallidos).toBe(0);
    });
  });

  describe('HU-2.3: cuenta inexistente', () => {
    it('401 USUARIO_NO_EXISTE con usuario y con correo, sin token', async () => {
      for (const id of ['nadie', 'nadie@correo.co']) {
        const r = await entrar(id).expect(401);
        expect(cuerpo(r)).toMatchObject({
          estadoHttp: 401,
          codigo: 'USUARIO_NO_EXISTE',
          mensaje: 'No existe una cuenta con ese usuario o correo.',
        });
        expect(r.body).not.toHaveProperty('token');
      }
    });

    it('no suma intento a otras cuentas', async () => {
      const c = await crearCuenta(dataSource, { usuario: 'ana.p' });
      await entrar('nadie').expect(401);
      expect((await leer(c.id)).intentos_fallidos).toBe(0);
    });
  });

  describe('HU-2.4: contraseña incorrecta y bloqueo', () => {
    it('suma un intento por fallo y el tercero bloquea', async () => {
      const c = await crearCuenta(dataSource, { usuario: 'ana.p' });

      let r = await entrar('ana.p', 'Otra#Clave9').expect(401);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
        mensaje: 'La contraseña es incorrecta. Inténtalo de nuevo.',
      });
      expect(await leer(c.id)).toEqual({
        intentos_fallidos: 1,
        estado: 'ACTIVO',
      });

      r = await entrar('ana.p', 'Otra#Clave9').expect(401);
      expect(cuerpo(r).codigo).toBe('CONTRASENA_INCORRECTA');
      expect((await leer(c.id)).intentos_fallidos).toBe(2);

      r = await entrar('ana.p', 'Otra#Clave9').expect(403);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'CUENTA_BLOQUEADA',
        mensaje:
          'Tu cuenta está bloqueada. Recupera tu contraseña para volver a entrar.',
      });
      expect(await leer(c.id)).toEqual({
        intentos_fallidos: 3,
        estado: 'BLOQUEADO',
      });
    });

    it('aplica también a root', async () => {
      const root = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ROOT,
        correo: 'root@aerolink.co',
      });
      await entrar('root@aerolink.co', 'Otra#Clave9').expect(401);
      await entrar('root@aerolink.co', 'Otra#Clave9').expect(401);
      await entrar('root@aerolink.co', 'Otra#Clave9').expect(403);
      expect((await leer(root.id)).estado).toBe('BLOQUEADO');
    });

    it('tres fallos simultáneos no pierden la cuenta', async () => {
      const c = await crearCuenta(dataSource, { usuario: 'ana.p' });
      await Promise.all([
        entrar('ana.p', 'Otra#Clave9'),
        entrar('ana.p', 'Otra#Clave9'),
        entrar('ana.p', 'Otra#Clave9'),
      ]);
      expect(await leer(c.id)).toEqual({
        intentos_fallidos: 3,
        estado: 'BLOQUEADO',
      });
    });
  });

  describe('HU-2.5: contraseña incorrecta en otros estados', () => {
    it.each([
      ['BLOQUEADO', { estado: EstadoUsuario.BLOQUEADO }],
      ['DESACTIVADO', { estado: EstadoUsuario.DESACTIVADO }],
      [
        'PENDIENTE_REGISTRO',
        {
          tipo: TipoUsuario.ADMINISTRADOR,
          estado: EstadoUsuario.PENDIENTE_REGISTRO,
        },
      ],
      ['eliminada', { eliminado: true }],
    ])('%s: mismo mensaje y no suma intento', async (_n, opciones) => {
      const c = await crearCuenta(dataSource, opciones);
      const r = await entrar(c.usuario, 'Otra#Clave9').expect(401);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
        mensaje: 'La contraseña es incorrecta. Inténtalo de nuevo.',
      });
      expect((await leer(c.id)).intentos_fallidos).toBe(0);
    });
  });

  describe('HU-2.6: contraseña correcta en cuentas no habilitadas', () => {
    it('BLOQUEADO: 403 CUENTA_BLOQUEADA sin token', async () => {
      const c = await crearCuenta(dataSource, {
        estado: EstadoUsuario.BLOQUEADO,
      });
      const r = await entrar(c.usuario).expect(403);
      expect(cuerpo(r).codigo).toBe('CUENTA_BLOQUEADA');
      expect(r.body).not.toHaveProperty('token');
    });

    it.each([
      ['DESACTIVADO', { estado: EstadoUsuario.DESACTIVADO }],
      ['eliminada', { eliminado: true }],
    ])('%s: 403 CUENTA_NO_DISPONIBLE', async (_n, opciones) => {
      const c = await crearCuenta(dataSource, opciones);
      const r = await entrar(c.usuario).expect(403);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'CUENTA_NO_DISPONIBLE',
        mensaje: 'Esta cuenta no está disponible.',
      });
    });
  });

  describe('HU-2.7: el contador vuelve a 0 al entrar', () => {
    it('dos fallos, un acierto y se necesitan tres fallos más para bloquear', async () => {
      const c = await crearCuenta(dataSource, { usuario: 'ana.p' });
      await entrar('ana.p', 'Otra#Clave9').expect(401);
      await entrar('ana.p', 'Otra#Clave9').expect(401);
      expect((await leer(c.id)).intentos_fallidos).toBe(2);

      await entrar('ana.p').expect(200);
      expect(await leer(c.id)).toEqual({
        intentos_fallidos: 0,
        estado: 'ACTIVO',
      });

      await entrar('ana.p', 'Otra#Clave9').expect(401);
      await entrar('ana.p', 'Otra#Clave9').expect(401);
      expect((await leer(c.id)).estado).toBe('ACTIVO');
      await entrar('ana.p', 'Otra#Clave9').expect(403);
      expect((await leer(c.id)).estado).toBe('BLOQUEADO');
    });
  });

  describe('validación de la entrada', () => {
    it.each([
      ['sin identificador', { contrasena: 'x' }],
      ['identificador vacío', { identificador: '  ', contrasena: 'x' }],
      ['sin contraseña', { identificador: 'ana.p' }],
      ['campos de más', { identificador: 'a', contrasena: 'x', extra: 1 }],
    ])('%s: 400 VALIDACION', async (_n, cuerpoEnviado) => {
      const r = await request(app.getHttpServer())
        .post('/api/auth/iniciar-sesion')
        .set('X-Turnstile-Token', 'valido')
        .send(cuerpoEnviado)
        .expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
    });
  });
});
