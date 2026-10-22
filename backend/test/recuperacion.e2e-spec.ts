import { createHash } from 'node:crypto';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CaptchaService } from '../src/captcha/captcha.service';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import {
  CONTRASENA_PRUEBA,
  CuentaCreada,
  OpcionesCuenta,
  crearCuenta,
} from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';

const MENSAJE_GENERICO =
  'Si el correo pertenece a una cuenta habilitada, te enviamos un enlace para restablecer la contraseña.';
const NUEVA = 'Nueva#Clave9';

interface FilaRecuperacion {
  token_hash: string;
  usado: boolean;
  fecha_creacion: Date;
  fecha_expiracion: Date;
}

describe('Recuperación de contraseña (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let correo: CorreoService;
  const verificarCaptcha = jest.fn<Promise<boolean>, [string]>();

  beforeAll(async () => {
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: verificarCaptcha }),
    );
    dataSource = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
    correo.limpiar();
    verificarCaptcha.mockReset();
    verificarCaptcha.mockImplementation((token) =>
      Promise.resolve(token === 'valido'),
    );
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  const solicitar = (
    correoCuenta: string,
    captcha: string | null = 'valido',
  ) => {
    const peticion = request(app.getHttpServer())
      .post('/api/auth/recuperar-contrasena')
      .send({ correo: correoCuenta });
    return captcha === null
      ? peticion
      : peticion.set('X-Turnstile-Token', captcha);
  };

  const verificar = (token: string) =>
    request(app.getHttpServer())
      .post('/api/auth/restablecer-contrasena/verificar')
      .send({ token });

  const restablecer = (token: string, contrasena: string = NUEVA) =>
    request(app.getHttpServer())
      .post('/api/auth/restablecer-contrasena')
      .send({ token, contrasena });

  const entrar = (identificador: string, contrasena: string) =>
    request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador, contrasena });

  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;

  /** Pide un enlace y devuelve el token en claro leído del correo. */
  async function pedirEnlace(correoCuenta: string): Promise<string> {
    correo.limpiar();
    await solicitar(correoCuenta).expect(200);
    await correo.esperarPendientes();
    return tokenDelUltimoCorreo();
  }

  function tokenDelUltimoCorreo(): string {
    const ultimo = correo.ultimoCorreo();
    const token = /token=([^"&]+)/.exec(ultimo?.html ?? '')?.[1];
    if (!token) {
      throw new Error('No hay enlace en el último correo');
    }
    return token;
  }

  const filas = (idUsuario: string): Promise<FilaRecuperacion[]> =>
    dataSource.query(
      `SELECT token_hash, usado, fecha_creacion, fecha_expiracion
         FROM recuperacion_contrasena WHERE id_usuario = $1
        ORDER BY fecha_creacion`,
      [idUsuario],
    );

  async function cuentaDe(opciones: OpcionesCuenta): Promise<CuentaCreada> {
    return crearCuenta(dataSource, { correo: 'ana@correo.co', ...opciones });
  }

  describe('HU-3.1: solicitud de una cuenta elegible', () => {
    it.each([
      ['ACTIVO', { estado: EstadoUsuario.ACTIVO }],
      ['BLOQUEADO', { estado: EstadoUsuario.BLOQUEADO }],
      ['root', { tipo: TipoUsuario.ROOT }],
    ])(
      '%s: mensaje genérico, correo en español con el enlace y vigencia de 1 hora',
      async (_n, opciones) => {
        const c = await cuentaDe(opciones);
        const r = await solicitar(' Ana@Correo.CO ').expect(200);
        expect(r.body).toEqual({ mensaje: MENSAJE_GENERICO });

        await correo.esperarPendientes();
        const enviado = correo.ultimoCorreo();
        expect(enviado?.para).toBe('ana@correo.co');
        expect(enviado?.asunto).toBe('Restablece tu contraseña de Aerolink');
        expect(enviado?.html).toContain('lang="es"');
        expect(enviado?.html).toContain(
          'http://localhost:4200/restablecer-contrasena?token=',
        );

        const [fila] = await filas(c.id);
        const vigencia =
          fila.fecha_expiracion.getTime() - fila.fecha_creacion.getTime();
        expect(vigencia).toBe(60 * 60 * 1000);
        expect(fila.usado).toBe(false);
      },
    );

    it('en la base solo queda el SHA-256 del token de 32 bytes', async () => {
      const c = await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);

      const [fila] = await filas(c.id);
      expect(fila.token_hash).toBe(
        createHash('sha256').update(token).digest('hex'),
      );

      const volcado = await dataSource.query<Record<string, unknown>[]>(
        `SELECT r::text AS fila FROM recuperacion_contrasena r`,
      );
      expect(JSON.stringify(volcado)).not.toContain(token);
      const enUsuario = await dataSource.query<{ coincide: boolean }[]>(
        `SELECT (u::text LIKE '%' || $1 || '%') AS coincide FROM usuario u`,
        [token],
      );
      expect(enUsuario.every((f) => !f.coincide)).toBe(true);
    });

    it('el enlace recién emitido es válido', async () => {
      await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      const r = await verificar(token).expect(200);
      expect(r.body).toEqual({ valido: true });
    });
  });

  describe('HU-3.2: correo sin cuenta elegible', () => {
    it('misma respuesta (estado y cuerpo) que en el caso elegible y no se envía nada', async () => {
      await cuentaDe({});
      const elegible = await solicitar('ana@correo.co').expect(200);
      correo.limpiar();

      await crearCuenta(dataSource, {
        correo: 'pendiente@correo.co',
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
      });
      await crearCuenta(dataSource, {
        correo: 'desactivada@correo.co',
        estado: EstadoUsuario.DESACTIVADO,
      });
      await crearCuenta(dataSource, {
        correo: 'eliminada@correo.co',
        eliminado: true,
      });

      for (const otro of [
        'nadie@correo.co',
        'pendiente@correo.co',
        'desactivada@correo.co',
        'eliminada@correo.co',
      ]) {
        const r = await solicitar(otro).expect(200);
        expect(r.body).toEqual(elegible.body);
      }
      await correo.esperarPendientes();
      expect(correo.ultimoCorreo()).toBeUndefined();
      const [{ total }] = await dataSource.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM recuperacion_contrasena`,
      );
      expect(total).toBe(1);
    });
  });

  describe('HU-3.3: CAPTCHA', () => {
    it.each([
      ['ausente', null],
      ['rechazado', 'malo'],
    ])(
      '%s: 400 CAPTCHA_INVALIDO, sin correo ni enlace',
      async (_n, captcha) => {
        const c = await cuentaDe({});
        const r = await solicitar('ana@correo.co', captcha).expect(400);
        expect(cuerpo(r).codigo).toBe('CAPTCHA_INVALIDO');
        await correo.esperarPendientes();
        expect(correo.ultimoCorreo()).toBeUndefined();
        expect(await filas(c.id)).toHaveLength(0);
      },
    );

    it('un correo con formato inválido responde 400 VALIDACION', async () => {
      const r = await solicitar('no-es-un-correo').expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          { campo: 'correo', mensaje: 'El correo no tiene un formato válido.' },
        ],
      });
    });
  });

  describe('HU-3.4: límite de 3 solicitudes por hora', () => {
    it('la cuarta recibe la misma respuesta y no envía otro correo', async () => {
      const c = await cuentaDe({});
      let ultimaRespuesta: unknown;
      for (let i = 0; i < 3; i++) {
        ultimaRespuesta = (await solicitar('ana@correo.co').expect(200)).body;
      }
      await correo.esperarPendientes();
      correo.limpiar();

      const cuarta = await solicitar('ana@correo.co').expect(200);
      await correo.esperarPendientes();
      expect(cuarta.body).toEqual(ultimaRespuesta);
      expect(cuarta.body).toEqual({ mensaje: MENSAJE_GENERICO });
      expect(correo.ultimoCorreo()).toBeUndefined();
      expect(await filas(c.id)).toHaveLength(3);
    });

    it('las solicitudes de hace más de una hora no cuentan', async () => {
      const c = await cuentaDe({});
      for (let i = 0; i < 3; i++) {
        await solicitar('ana@correo.co').expect(200);
      }
      await dataSource.query(
        `UPDATE recuperacion_contrasena
            SET fecha_creacion = now() - interval '61 minutes'
          WHERE id_usuario = $1`,
        [c.id],
      );
      correo.limpiar();
      await solicitar('ana@correo.co').expect(200);
      await correo.esperarPendientes();
      expect(correo.ultimoCorreo()).toBeDefined();
    });

    it('solicitudes simultáneas no superan el límite', async () => {
      const c = await cuentaDe({});
      await Promise.all(
        Array.from({ length: 6 }, () => solicitar('ana@correo.co')),
      );
      expect(await filas(c.id)).toHaveLength(3);
    });
  });

  describe('HU-3.5: un enlace nuevo invalida los anteriores', () => {
    it('el primer enlace queda usado y el segundo sirve', async () => {
      const c = await cuentaDe({});
      const primero = await pedirEnlace('ana@correo.co');
      const segundo = await pedirEnlace('ana@correo.co');
      expect(segundo).not.toBe(primero);

      const r = await verificar(primero).expect(400);
      expect(cuerpo(r).codigo).toBe('ENLACE_INVALIDO');
      await restablecer(primero).expect(400);
      await verificar(segundo).expect(200);

      const todas = await filas(c.id);
      expect(todas.map((f) => f.usado)).toEqual([true, false]);
    });
  });

  describe('HU-3.6: restablecer', () => {
    it('cambia la contraseña: entra con la nueva y ya no con la anterior', async () => {
      const c = await cuentaDe({ usuario: 'ana.p' });
      const token = await pedirEnlace('ana@correo.co');
      const r = await restablecer(token).expect(200);
      expect(r.body).toEqual({
        mensaje: 'Tu contraseña se actualizó. Ya puedes iniciar sesión.',
      });
      expect(r.body).not.toHaveProperty('token');

      await entrar('ana.p', NUEVA).expect(200);
      const vieja = await entrar('ana.p', CONTRASENA_PRUEBA).expect(401);
      expect(cuerpo(vieja).codigo).toBe('CONTRASENA_INCORRECTA');

      const [{ contrasena_hash: hash }] = await dataSource.query<
        { contrasena_hash: string }[]
      >(`SELECT contrasena_hash FROM usuario WHERE id_usuario = $1`, [c.id]);
      expect(hash).toMatch(/^\$argon2id\$/);
    });

    it('una cuenta BLOQUEADO pasa a ACTIVO y los intentos vuelven a 0', async () => {
      const c = await cuentaDe({
        usuario: 'ana.p',
        estado: EstadoUsuario.BLOQUEADO,
        intentosFallidos: 3,
      });
      const bloqueada = await entrar('ana.p', CONTRASENA_PRUEBA).expect(403);
      expect(cuerpo(bloqueada).codigo).toBe('CUENTA_BLOQUEADA');

      const token = await pedirEnlace('ana@correo.co');
      await restablecer(token).expect(200);

      const [fila] = await dataSource.query<
        { estado: string; intentos_fallidos: number }[]
      >(`SELECT estado, intentos_fallidos FROM usuario WHERE id_usuario = $1`, [
        c.id,
      ]);
      expect(fila).toEqual({ estado: 'ACTIVO', intentos_fallidos: 0 });
      await entrar('ana.p', NUEVA).expect(200);
    });

    it('una cuenta ACTIVO con intentos fallidos los reinicia', async () => {
      const c = await cuentaDe({ intentosFallidos: 2 });
      const token = await pedirEnlace('ana@correo.co');
      await restablecer(token).expect(200);
      const [fila] = await dataSource.query<{ intentos_fallidos: number }[]>(
        `SELECT intentos_fallidos FROM usuario WHERE id_usuario = $1`,
        [c.id],
      );
      expect(fila.intentos_fallidos).toBe(0);
    });

    it('root también recupera su contraseña', async () => {
      await cuentaDe({ tipo: TipoUsuario.ROOT, correo: 'root@aerolink.co' });
      const token = await pedirEnlace('root@aerolink.co');
      await restablecer(token).expect(200);
      await entrar('root@aerolink.co', NUEVA).expect(200);
    });

    it('los enlaces de la cuenta quedan usados y el enlace no se puede reutilizar', async () => {
      const c = await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      await restablecer(token).expect(200);
      expect((await filas(c.id)).every((f) => f.usado)).toBe(true);

      const otra = await restablecer(token, 'Otra#Clave8').expect(400);
      expect(cuerpo(otra).codigo).toBe('ENLACE_INVALIDO');
      await verificar(token).expect(400);
    });

    it('los tokens de sesión anteriores siguen sirviendo', async () => {
      await cuentaDe({ usuario: 'ana.p' });
      const sesion = await entrar('ana.p', CONTRASENA_PRUEBA).expect(200);
      const jwt = (sesion.body as { token: string }).token;
      const token = await pedirEnlace('ana@correo.co');
      await restablecer(token).expect(200);
      await request(app.getHttpServer())
        .get('/api/usuarios/yo')
        .set('Authorization', `Bearer ${jwt}`)
        .expect(200);
    });

    it('dos envíos simultáneos con el mismo enlace: solo uno tiene éxito', async () => {
      await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      const respuestas = await Promise.all([
        restablecer(token, 'Primera#Clave1'),
        restablecer(token, 'Segunda#Clave2'),
      ]);
      expect(respuestas.map((r) => r.status).sort()).toEqual([200, 400]);
    });
  });

  describe('HU-3.7: contraseña sin el formato', () => {
    it('400 VALIDACION con el mensaje del formato; la contraseña no cambia y el enlace sigue sirviendo', async () => {
      await cuentaDe({ usuario: 'ana.p' });
      const token = await pedirEnlace('ana@correo.co');
      const r = await restablecer(token, 'corta').expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'contrasena',
            mensaje:
              'La contraseña debe tener de 8 a 64 caracteres, con mayúscula, minúscula, número y un carácter especial, y sin caracteres de control.',
          },
        ],
      });
      await entrar('ana.p', CONTRASENA_PRUEBA).expect(200);
      await verificar(token).expect(200);
      await restablecer(token).expect(200);
    });

    it.each([
      ['sin token', { contrasena: NUEVA }],
      ['token vacío', { token: '', contrasena: NUEVA }],
      ['sin contraseña', { token: 'abc' }],
      ['campos de más', { token: 'abc', contrasena: NUEVA, extra: 1 }],
    ])('%s: 400 VALIDACION', async (_n, cuerpoEnviado) => {
      const r = await request(app.getHttpServer())
        .post('/api/auth/restablecer-contrasena')
        .send(cuerpoEnviado)
        .expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
    });

    it('verificar sin token: 400 VALIDACION', async () => {
      const r = await request(app.getHttpServer())
        .post('/api/auth/restablecer-contrasena/verificar')
        .send({})
        .expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
    });
  });

  describe('HU-3.8: enlace no válido', () => {
    const MENSAJE = 'El enlace no es válido o ya venció. Solicita uno nuevo.';

    async function esInvalido(token: string, id?: string, hash?: string) {
      const v = await verificar(token).expect(400);
      expect(cuerpo(v)).toMatchObject({
        estadoHttp: 400,
        codigo: 'ENLACE_INVALIDO',
        mensaje: MENSAJE,
      });
      const r = await restablecer(token).expect(400);
      expect(cuerpo(r).codigo).toBe('ENLACE_INVALIDO');
      if (id) {
        const [fila] = await dataSource.query<{ contrasena_hash: string }[]>(
          `SELECT contrasena_hash FROM usuario WHERE id_usuario = $1`,
          [id],
        );
        expect(fila.contrasena_hash).toBe(hash);
      }
    }

    async function hashActual(id: string): Promise<string> {
      const [fila] = await dataSource.query<{ contrasena_hash: string }[]>(
        `SELECT contrasena_hash FROM usuario WHERE id_usuario = $1`,
        [id],
      );
      return fila.contrasena_hash;
    }

    it('inexistente o mal formado', async () => {
      await esInvalido('A'.repeat(43));
      await esInvalido('basura');
    });

    it('vencido', async () => {
      const c = await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      const antes = await hashActual(c.id);
      await dataSource.query(
        `UPDATE recuperacion_contrasena
            SET fecha_expiracion = now() - interval '1 second'
          WHERE id_usuario = $1`,
        [c.id],
      );
      await esInvalido(token, c.id, antes);
    });

    it('usado', async () => {
      const c = await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      const antes = await hashActual(c.id);
      await dataSource.query(
        `UPDATE recuperacion_contrasena SET usado = true WHERE id_usuario = $1`,
        [c.id],
      );
      await esInvalido(token, c.id, antes);
    });

    it.each([
      ['DESACTIVADO', `estado = 'DESACTIVADO'`],
      ['eliminada', `eliminado = true`],
    ])('cuenta %s después de emitir el enlace', async (_n, cambio) => {
      const c = await cuentaDe({});
      const token = await pedirEnlace('ana@correo.co');
      const antes = await hashActual(c.id);
      await dataSource.query(
        `UPDATE usuario SET ${cambio} WHERE id_usuario = $1`,
        [c.id],
      );
      await esInvalido(token, c.id, antes);
    });
  });
});
