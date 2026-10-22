import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CaptchaService } from '../src/captcha/captcha.service';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { verificar } from '../src/common/seguridad/contrasenas';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import {
  CONTRASENA_PRUEBA,
  CuentaCreada,
  crearCuenta,
} from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const NUEVA = 'Otra#Clave22';

interface FilaCuenta {
  contrasena_hash: string;
  intentos_fallidos: number;
  estado: string;
}

type Cambio = Partial<{
  contrasenaActual: string;
  contrasenaNueva: string;
  confirmacionContrasena: string;
}>;

describe('Cambiar contraseña (e2e, HU-4.7)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: () => Promise.resolve(true) }),
    );
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  const cambiar = (
    cuenta: CuentaCreada,
    cambio: Cambio = {},
    token: string = firmarToken(cuenta.id),
  ) =>
    request(app.getHttpServer())
      .post('/api/auth/cambiar-contrasena')
      .set('Authorization', `Bearer ${token}`)
      .send({
        contrasenaActual: CONTRASENA_PRUEBA,
        contrasenaNueva: NUEVA,
        confirmacionContrasena: NUEVA,
        ...cambio,
      });

  const entrar = (cuenta: CuentaCreada, contrasena: string) =>
    request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador: cuenta.usuario, contrasena });

  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;
  const fila = async (id: string): Promise<FilaCuenta> => {
    const filas: FilaCuenta[] = await dataSource.query(
      `SELECT contrasena_hash, intentos_fallidos, estado FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    return filas[0];
  };

  describe('cambio correcto', () => {
    it.each([
      ['un cliente', { tipo: TipoUsuario.CLIENTE }],
      [
        'un administrador',
        { tipo: TipoUsuario.ADMINISTRADOR, datosPersonales: true },
      ],
      ['root', { tipo: TipoUsuario.ROOT }],
    ])(
      '%s cambia su contraseña (argon2id), entra con la nueva y la anterior deja de servir',
      async (_n, opciones) => {
        const c = await crearCuenta(dataSource, opciones);
        const r = await cambiar(c).expect(200);
        expect(r.body).toEqual({ mensaje: 'Tu contraseña se actualizó.' });

        const f = await fila(c.id);
        expect(f.contrasena_hash).toMatch(/^\$argon2id\$/);
        expect(await verificar(f.contrasena_hash, NUEVA)).toBe(true);

        await entrar(c, NUEVA).expect(200);
        await entrar(c, CONTRASENA_PRUEBA).expect(401);
      },
    );

    it('el token con el que se hizo el cambio sigue sirviendo', async () => {
      const c = await crearCuenta(dataSource);
      const token = firmarToken(c.id);
      await cambiar(c, {}, token).expect(200);
      await request(app.getHttpServer())
        .get('/api/usuarios/yo')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      // Y se puede volver a cambiar con ese mismo token, ahora con la nueva como actual.
      await cambiar(
        c,
        {
          contrasenaActual: NUEVA,
          contrasenaNueva: 'Tercera#Clave3',
          confirmacionContrasena: 'Tercera#Clave3',
        },
        token,
      ).expect(200);
    });

    it('la respuesta no incluye el hash ni las contraseñas', async () => {
      const c = await crearCuenta(dataSource);
      const r = await cambiar(c).expect(200);
      expect(JSON.stringify(r.body)).not.toMatch(/hash|argon2|Clave#|Clave22/i);
    });
  });

  describe('los cuatro errores: 400 por campo, sin cambios y nunca 401', () => {
    it('la contraseña actual es incorrecta', async () => {
      const c = await crearCuenta(dataSource);
      const antes = await fila(c.id);
      const r = await cambiar(c, { contrasenaActual: 'Mala#Clave99' }).expect(
        400,
      );
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 400,
        codigo: 'CONTRASENA_ACTUAL_INCORRECTA',
        errores: [
          {
            campo: 'contrasenaActual',
            mensaje: 'La contraseña actual es incorrecta.',
          },
        ],
        ruta: '/api/auth/cambiar-contrasena',
      });
      expect(await fila(c.id)).toEqual(antes);
    });

    it('la actual incorrecta no suma intentos fallidos ni bloquea, ni siquiera tras muchos intentos', async () => {
      const c = await crearCuenta(dataSource);
      for (let i = 0; i < 5; i += 1) {
        await cambiar(c, { contrasenaActual: 'Mala#Clave99' }).expect(400);
      }
      const f = await fila(c.id);
      expect(f.intentos_fallidos).toBe(0);
      expect(f.estado).toBe('ACTIVO');
      // La sesión sigue abierta y la contraseña verdadera sigue sirviendo.
      await cambiar(c).expect(200);
    });

    it.each([
      'Co1#a',
      'sin-mayuscula1#',
      'SIN-MINUSCULA1#',
      'SinNumero#x',
      'SinEspecial1x',
    ])('la nueva «%s» no tiene el formato de RNF-03', async (nueva) => {
      const c = await crearCuenta(dataSource);
      const antes = await fila(c.id);
      const r = await cambiar(c, {
        contrasenaNueva: nueva,
        confirmacionContrasena: nueva,
      }).expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
      expect(cuerpo(r).errores?.map((e) => e.campo)).toEqual([
        'contrasenaNueva',
      ]);
      expect(await fila(c.id)).toEqual(antes);
    });

    it('la nueva es igual a la actual', async () => {
      const c = await crearCuenta(dataSource);
      const antes = await fila(c.id);
      const r = await cambiar(c, {
        contrasenaNueva: CONTRASENA_PRUEBA,
        confirmacionContrasena: CONTRASENA_PRUEBA,
      }).expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'contrasenaNueva',
            mensaje: 'La contraseña nueva debe ser distinta de la actual.',
          },
        ],
      });
      expect(await fila(c.id)).toEqual(antes);
    });

    it('la repetición no coincide', async () => {
      const c = await crearCuenta(dataSource);
      const antes = await fila(c.id);
      const r = await cambiar(c, {
        confirmacionContrasena: 'Otra#Clave23',
      }).expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'confirmacionContrasena',
            mensaje: 'Las contraseñas no coinciden.',
          },
        ],
      });
      expect(await fila(c.id)).toEqual(antes);
    });

    it('una petición con campos faltantes o no declarados responde 400', async () => {
      const c = await crearCuenta(dataSource);
      const r = await request(app.getHttpServer())
        .post('/api/auth/cambiar-contrasena')
        .set('Authorization', `Bearer ${firmarToken(c.id)}`)
        .send({ contrasenaNueva: NUEVA, usuario: 'otro' })
        .expect(400);
      const campos = cuerpo(r).errores?.map((e) => e.campo) ?? [];
      expect(campos).toEqual(
        expect.arrayContaining([
          'contrasenaActual',
          'confirmacionContrasena',
          'usuario',
        ]),
      );
    });
  });

  describe('HU-4.8: quién puede cambiarla', () => {
    it('un administrador PENDIENTE_REGISTRO recibe 403 REGISTRO_PENDIENTE', async () => {
      const p = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
      });
      const antes = await fila(p.id);
      const r = await cambiar(p).expect(403);
      expect(cuerpo(r).codigo).toBe('REGISTRO_PENDIENTE');
      expect(await fila(p.id)).toEqual(antes);
    });

    it('sin token responde 401 NO_AUTENTICADO', async () => {
      const r = await request(app.getHttpServer())
        .post('/api/auth/cambiar-contrasena')
        .send({
          contrasenaActual: CONTRASENA_PRUEBA,
          contrasenaNueva: NUEVA,
          confirmacionContrasena: NUEVA,
        })
        .expect(401);
      expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
    });

    it.each([
      ['BLOQUEADO', { estado: EstadoUsuario.BLOQUEADO }],
      ['DESACTIVADO', { estado: EstadoUsuario.DESACTIVADO }],
      ['eliminada', { eliminado: true }],
    ])('una cuenta %s recibe 401', async (_n, opciones) => {
      const c = await crearCuenta(dataSource, opciones);
      await cambiar(c).expect(401);
    });
  });
});

describe('Límite de /api/auth/cambiar-contrasena (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e(undefined, { conLimite: true });
    dataSource = app.get(DataSource);
    await limpiarBase(dataSource);
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  it('la solicitud 11 en un minuto responde 429', async () => {
    const c = await crearCuenta(dataSource);
    const enviar = () =>
      request(app.getHttpServer())
        .post('/api/auth/cambiar-contrasena')
        .set('Authorization', `Bearer ${firmarToken(c.id)}`)
        .send({
          contrasenaActual: 'Mala#Clave99',
          contrasenaNueva: NUEVA,
          confirmacionContrasena: NUEVA,
        });

    for (let i = 1; i <= 10; i += 1) {
      await enviar().expect(400);
    }
    const r = await enviar().expect(429);
    expect((r.body as CuerpoError).codigo).toBe('DEMASIADAS_SOLICITUDES');
  });
});
