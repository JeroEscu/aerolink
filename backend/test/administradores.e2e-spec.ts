import { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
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
  crearAdministradorPendiente,
  crearCuenta,
} from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';

interface FilaAdministrador {
  id_usuario: string;
  tipo: string;
  usuario: string;
  correo: string;
  contrasena_hash: string;
  estado: string;
  eliminado: boolean;
  intentos_fallidos: number;
  fecha_creacion: Date;
  nombres: string | null;
}

interface AdministradorRespuesta {
  id: string;
  correo: string;
  usuario: string | null;
  nombreCompleto: string | null;
  estado: string;
  fechaCreacion: string;
}

describe('Administradores: crear y reenviar clave (e2e, HU-6)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let correo: CorreoService;
  let urlIngreso: string;
  let tokenRoot: string;

  beforeAll(async () => {
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: () => Promise.resolve(true) }),
    );
    dataSource = app.get(DataSource);
    correo = app.get(CorreoService);
    urlIngreso = `${app
      .get(ConfigService)
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '')}/iniciar-sesion`;
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
    correo.limpiar();
    await crearCuenta(dataSource, {
      tipo: TipoUsuario.ROOT,
      correo: 'root@aerolink.co',
    });
    tokenRoot = await iniciarSesion('root');
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  const entrar = (identificador: string, contrasena = CONTRASENA_PRUEBA) =>
    request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador, contrasena });

  async function iniciarSesion(
    identificador: string,
    contrasena = CONTRASENA_PRUEBA,
  ): Promise<string> {
    const respuesta = await entrar(identificador, contrasena).expect(200);
    return (respuesta.body as { token: string }).token;
  }

  const crear = (cuerpo: unknown, token: string | null = tokenRoot) => {
    const peticion = request(app.getHttpServer())
      .post('/api/administradores')
      .send(cuerpo as object);
    return token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;
  };

  const reenviar = (id: string, token: string | null = tokenRoot) => {
    const peticion = request(app.getHttpServer()).post(
      `/api/administradores/${id}/reenviar-clave`,
    );
    return token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;
  };

  const cuerpoError = (r: { body: unknown }) => r.body as CuerpoError;

  async function leerPorCorreo(
    correoCuenta: string,
  ): Promise<FilaAdministrador | undefined> {
    const filas: FilaAdministrador[] = await dataSource.query(
      `SELECT * FROM usuario WHERE lower(correo) = $1`,
      [correoCuenta.toLowerCase()],
    );
    return filas[0];
  }

  async function leer(id: string): Promise<FilaAdministrador> {
    const filas: FilaAdministrador[] = await dataSource.query(
      `SELECT * FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    return filas[0];
  }

  /** Espera los envíos en segundo plano y devuelve el último correo (modo memoria). */
  async function ultimoCorreo() {
    await correo.esperarPendientes();
    return correo.ultimoCorreo();
  }

  /** La temporal tal como la lee quien abre el correo (el HTML escapa `&`). */
  function temporalDe(html: string): string {
    const [, escapada] = /Contraseña temporal: ([^<]+)</.exec(html)!;
    return escapada.replace(/&amp;/g, '&');
  }

  describe('HU-6.1: crear con un correo nuevo', () => {
    it('crea la cuenta pendiente, con el correo en minúsculas y la temporal en argon2id', async () => {
      const respuesta = await crear({
        correo: '  Nuevo.Admin@Aerolink.COM ',
      }).expect(201);
      const dto = respuesta.body as AdministradorRespuesta;

      expect(dto).toMatchObject({
        correo: 'nuevo.admin@aerolink.com',
        usuario: null,
        nombreCompleto: null,
        estado: 'PENDIENTE_REGISTRO',
      });
      expect(Object.keys(dto).sort()).toEqual([
        'correo',
        'estado',
        'fechaCreacion',
        'id',
        'nombreCompleto',
        'usuario',
      ]);
      expect(new Date(dto.fechaCreacion).toISOString()).toBe(dto.fechaCreacion);

      const fila = await leer(dto.id);
      expect(fila).toMatchObject({
        tipo: 'ADMINISTRADOR',
        estado: 'PENDIENTE_REGISTRO',
        correo: 'nuevo.admin@aerolink.com',
        eliminado: false,
        intentos_fallidos: 0,
      });
      expect(fila.usuario).toMatch(/^adm_[a-z0-9]{8}$/);
      expect(fila.contrasena_hash.startsWith('$argon2id$')).toBe(true);
      expect(fila.fecha_creacion).toBeInstanceOf(Date);
    });

    it('envía el correo con el enlace, el correo de acceso y la temporal, sin el usuario provisional', async () => {
      const respuesta = await crear({
        correo: 'nuevo.admin@aerolink.com',
      }).expect(201);
      const id = (respuesta.body as AdministradorRespuesta).id;

      const enviado = (await ultimoCorreo())!;
      expect(enviado.para).toBe('nuevo.admin@aerolink.com');
      expect(enviado.asunto).toBe('Tu cuenta de administrador en Aerolink');
      expect(enviado.html).toContain(`href="${urlIngreso}"`);
      expect(enviado.html).toContain('nuevo.admin@aerolink.com');
      expect(temporalDe(enviado.html)).toHaveLength(16);
      expect(enviado.html).not.toContain((await leer(id)).usuario);
    });

    it('la cuenta aparece como pendiente y su temporal no está en claro en la base', async () => {
      const respuesta = await crear({ correo: 'otro@aerolink.com' }).expect(
        201,
      );
      const id = (respuesta.body as AdministradorRespuesta).id;
      const temporal = temporalDe((await ultimoCorreo())!.html);
      const fila = await leer(id);
      expect(JSON.stringify(fila)).not.toContain(temporal);
    });
  });

  describe('HU-6.2: correo repetido', () => {
    it.each([
      ['un cliente', { tipo: TipoUsuario.CLIENTE }],
      ['un administrador activo', { tipo: TipoUsuario.ADMINISTRADOR }],
      [
        'un administrador eliminado',
        {
          tipo: TipoUsuario.ADMINISTRADOR,
          eliminado: true,
          estado: EstadoUsuario.DESACTIVADO,
        },
      ],
      [
        'un administrador pendiente',
        {
          tipo: TipoUsuario.ADMINISTRADOR,
          estado: EstadoUsuario.PENDIENTE_REGISTRO,
        },
      ],
    ])(
      'responde 409 si lo usa %s, sin distinguir mayúsculas',
      async (_n, opciones) => {
        await crearCuenta(dataSource, {
          ...opciones,
          correo: 'repetido@aerolink.com',
        });
        const antes = await dataSource.query<{ total: number }[]>(
          `SELECT count(*)::int AS total FROM usuario`,
        );

        const respuesta = await crear({
          correo: 'REPETIDO@Aerolink.com',
        }).expect(409);

        expect(cuerpoError(respuesta)).toMatchObject({
          codigo: 'DATO_REPETIDO',
          errores: [
            { campo: 'correo', mensaje: 'Ese correo ya está registrado.' },
          ],
        });
        const despues = await dataSource.query<{ total: number }[]>(
          `SELECT count(*)::int AS total FROM usuario`,
        );
        expect(despues[0].total).toBe(antes[0].total);
        expect(await ultimoCorreo()).toBeUndefined();
      },
    );

    it('responde 409 si lo usa root', async () => {
      await crear({ correo: 'ROOT@aerolink.co' }).expect(409);
      expect(await ultimoCorreo()).toBeUndefined();
    });
  });

  describe('HU-6.3: validación del correo', () => {
    it.each([
      ['vacío', ''],
      ['sin formato', 'no-es-un-correo'],
      ['de más de 254 caracteres', `${'a'.repeat(250)}@b.co`],
    ])('responde 400 con un correo %s y no crea nada', async (_n, valor) => {
      const respuesta = await crear({ correo: valor }).expect(400);
      expect(cuerpoError(respuesta)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          { campo: 'correo', mensaje: 'El correo no tiene un formato válido.' },
        ],
      });
      const filas = await dataSource.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM usuario WHERE tipo = 'ADMINISTRADOR'`,
      );
      expect(filas[0].total).toBe(0);
      expect(await ultimoCorreo()).toBeUndefined();
    });

    it('responde 400 si falta el campo o llegan campos de más', async () => {
      await crear({}).expect(400);
      await crear({ correo: 'a@b.co', estado: 'ACTIVO' }).expect(400);
    });
  });

  describe('HU-6.4: el administrador nuevo entra con la temporal', () => {
    it('entra con su correo y con su usuario provisional, y el perfil responde 403 REGISTRO_PENDIENTE', async () => {
      const respuesta = await crear({ correo: 'nuevo@aerolink.com' }).expect(
        201,
      );
      const id = (respuesta.body as AdministradorRespuesta).id;
      const temporal = temporalDe((await ultimoCorreo())!.html);
      const provisional = (await leer(id)).usuario;

      const porCorreo = await entrar('nuevo@aerolink.com', temporal).expect(
        200,
      );
      expect((porCorreo.body as { usuario: unknown }).usuario).toMatchObject({
        correo: 'nuevo@aerolink.com',
        tipo: 'ADMINISTRADOR',
        estado: 'PENDIENTE_REGISTRO',
        usuario: null,
      });
      const porUsuario = await entrar(provisional, temporal).expect(200);
      const token = (porUsuario.body as { token: string }).token;

      const perfil = await request(app.getHttpServer())
        .get('/api/usuarios/yo/perfil')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      expect(cuerpoError(perfil).codigo).toBe('REGISTRO_PENDIENTE');
    });

    it('una temporal incorrecta no suma intentos fallidos', async () => {
      const respuesta = await crear({ correo: 'nuevo@aerolink.com' }).expect(
        201,
      );
      const id = (respuesta.body as AdministradorRespuesta).id;

      for (let i = 0; i < 4; i++) {
        const mala = await entrar('nuevo@aerolink.com', 'Mala#Clave123').expect(
          401,
        );
        expect(cuerpoError(mala).codigo).toBe('CONTRASENA_INCORRECTA');
      }
      const fila = await leer(id);
      expect(fila.intentos_fallidos).toBe(0);
      expect(fila.estado).toBe('PENDIENTE_REGISTRO');
    });
  });

  describe('HU-6.5: reenviar la clave inicial', () => {
    it('genera otra temporal, invalida la anterior y envía otro correo', async () => {
      const respuesta = await crear({ correo: 'nuevo@aerolink.com' }).expect(
        201,
      );
      const id = (respuesta.body as AdministradorRespuesta).id;
      const anterior = temporalDe((await ultimoCorreo())!.html);
      const hashAnterior = (await leer(id)).contrasena_hash;
      correo.limpiar();

      const reenvio = await reenviar(id).expect(200);
      expect(reenvio.body).toEqual({
        mensaje: 'Enviamos una nueva clave inicial a nuevo@aerolink.com.',
      });

      const enviado = (await ultimoCorreo())!;
      expect(enviado.para).toBe('nuevo@aerolink.com');
      expect(enviado.asunto).toBe('Tu nueva clave inicial de Aerolink');
      expect(enviado.html).toContain(`href="${urlIngreso}"`);
      const nueva = temporalDe(enviado.html);
      expect(nueva).toHaveLength(16);
      expect(nueva).not.toBe(anterior);

      const fila = await leer(id);
      expect(fila.contrasena_hash).not.toBe(hashAnterior);
      expect(fila.contrasena_hash.startsWith('$argon2id$')).toBe(true);
      expect(fila.estado).toBe('PENDIENTE_REGISTRO');

      const conAnterior = await entrar('nuevo@aerolink.com', anterior).expect(
        401,
      );
      expect(cuerpoError(conAnterior)).toMatchObject({
        codigo: 'CONTRASENA_INCORRECTA',
        mensaje: expect.stringContaining(
          'La contraseña es incorrecta',
        ) as string,
      });
      await entrar('nuevo@aerolink.com', nueva).expect(200);
    });

    it('reenviar varias veces seguidas funciona siempre y solo sirve la última', async () => {
      const respuesta = await crear({ correo: 'nuevo@aerolink.com' }).expect(
        201,
      );
      const id = (respuesta.body as AdministradorRespuesta).id;
      const temporales = [temporalDe((await ultimoCorreo())!.html)];

      for (let i = 0; i < 3; i++) {
        await reenviar(id).expect(200);
        temporales.push(temporalDe((await ultimoCorreo())!.html));
      }

      expect(new Set(temporales).size).toBe(4);
      for (const vieja of temporales.slice(0, -1)) {
        await entrar('nuevo@aerolink.com', vieja).expect(401);
      }
      await entrar('nuevo@aerolink.com', temporales[3]).expect(200);
    });
  });

  describe('HU-6.6: reenviar a quien no corresponde', () => {
    it('responde 409 CONFLICTO si ya no está pendiente y no cambia nada', async () => {
      const activo = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const antes = await leer(activo.id);

      const respuesta = await reenviar(activo.id).expect(409);

      expect(cuerpoError(respuesta)).toMatchObject({
        codigo: 'CONFLICTO',
        mensaje: 'Este administrador ya completó su registro.',
      });
      expect((await leer(activo.id)).contrasena_hash).toBe(
        antes.contrasena_hash,
      );
      expect(await ultimoCorreo()).toBeUndefined();
    });

    it.each([
      [
        'un id que no existe',
        () => Promise.resolve('3b1f6c3e-2f5e-4a8b-9a39-0c6f1f9d2e10'),
      ],
      [
        'un administrador eliminado',
        async (ds: DataSource) =>
          (
            await crearCuenta(ds, {
              tipo: TipoUsuario.ADMINISTRADOR,
              estado: EstadoUsuario.DESACTIVADO,
              eliminado: true,
              datosPersonales: true,
            })
          ).id,
      ],
      [
        'un cliente',
        async (ds: DataSource) =>
          (await crearCuenta(ds, { tipo: TipoUsuario.CLIENTE })).id,
      ],
      ['un id que no es un UUID', () => Promise.resolve('no-es-un-uuid')],
    ])('responde 404 con %s', async (_n, preparar) => {
      const id = await preparar(dataSource);
      const respuesta = await reenviar(id).expect(404);
      expect(cuerpoError(respuesta)).toMatchObject({
        codigo: 'NO_ENCONTRADO',
        mensaje: 'No se encontró el administrador.',
      });
      expect(await ultimoCorreo()).toBeUndefined();
    });
  });

  describe('HU-6.7: permisos', () => {
    it('cliente: 403; administrador: 403; sin token: 401', async () => {
      await crearCuenta(dataSource, {
        usuario: 'cliente1',
        correo: 'cliente1@correo.co',
      });
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
        usuario: 'admin1',
        correo: 'admin1@correo.co',
      });
      const pendiente = await crearAdministradorPendiente(dataSource);
      const tokenCliente = await iniciarSesion('cliente1');
      const tokenAdmin = await iniciarSesion('admin1');

      for (const token of [tokenCliente, tokenAdmin]) {
        const creando = await crear({ correo: 'x@y.co' }, token).expect(403);
        expect(cuerpoError(creando).codigo).toBe('PROHIBIDO');
        const reenviando = await reenviar(pendiente.id, token).expect(403);
        expect(cuerpoError(reenviando).codigo).toBe('PROHIBIDO');
      }
      await crear({ correo: 'x@y.co' }, null).expect(401);
      await reenviar(pendiente.id, null).expect(401);

      expect(await leerPorCorreo('x@y.co')).toBeUndefined();
      expect(await ultimoCorreo()).toBeUndefined();
    });

    it('un administrador pendiente recibe 403 REGISTRO_PENDIENTE', async () => {
      const pendiente = await crearAdministradorPendiente(dataSource, {
        correo: 'pend@correo.co',
      });
      const token = await iniciarSesion('pend@correo.co', pendiente.contrasena);
      const respuesta = await crear({ correo: 'x@y.co' }, token).expect(403);
      expect(cuerpoError(respuesta).codigo).toBe('REGISTRO_PENDIENTE');
    });

    it('ninguna respuesta incluye contrasena_hash ni la temporal', async () => {
      const creada = await crear({ correo: 'nuevo@aerolink.com' }).expect(201);
      const temporal = temporalDe((await ultimoCorreo())!.html);
      const id = (creada.body as AdministradorRespuesta).id;
      const reenviada = await reenviar(id).expect(200);
      const nueva = temporalDe((await ultimoCorreo())!.html);
      const errores = [
        await crear({ correo: 'nuevo@aerolink.com' }).expect(409),
        await reenviar('no-es-uuid').expect(404),
      ];

      for (const r of [creada, reenviada, ...errores]) {
        const texto = JSON.stringify(r.body);
        expect(texto).not.toContain('contrasena');
        expect(texto).not.toContain('$argon2');
        expect(texto).not.toContain(temporal);
        expect(texto).not.toContain(nueva);
      }
    });
  });

  describe('HU-6.8: la temporal se guarda solo como hash argon2id', () => {
    it('contrasena_hash empieza por $argon2id$ y no contiene la temporal', async () => {
      const creada = await crear({ correo: 'nuevo@aerolink.com' }).expect(201);
      const id = (creada.body as AdministradorRespuesta).id;
      const temporal = temporalDe((await ultimoCorreo())!.html);

      const fila = await leer(id);
      expect(fila.contrasena_hash.startsWith('$argon2id$')).toBe(true);
      expect(fila.contrasena_hash).not.toContain(temporal);
      // Tampoco queda en ninguna otra columna.
      expect(JSON.stringify({ ...fila, contrasena_hash: '' })).not.toContain(
        temporal,
      );
    });
  });
});

describe('Administradores: lista y acciones (e2e, HU-8)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let correo: CorreoService;
  let tokenRoot: string;
  let idRoot: string;

  beforeAll(async () => {
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: () => Promise.resolve(true) }),
    );
    dataSource = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
    correo.limpiar();
    idRoot = (
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ROOT,
        correo: 'root@aerolink.co',
      })
    ).id;
    tokenRoot = await iniciarSesion('root');
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  const entrar = (identificador: string, contrasena = CONTRASENA_PRUEBA) =>
    request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador, contrasena });

  async function iniciarSesion(
    identificador: string,
    contrasena = CONTRASENA_PRUEBA,
  ): Promise<string> {
    const r = await entrar(identificador, contrasena).expect(200);
    return (r.body as { token: string }).token;
  }

  const con = (peticion: request.Test, token: string | null = tokenRoot) =>
    token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;

  const http = () => request(app.getHttpServer());
  const listar = (consulta = '', token: string | null = tokenRoot) =>
    con(http().get(`/api/administradores${consulta}`), token);
  const accion = (
    ruta: 'desactivar' | 'reactivar',
    id: string,
    token: string | null = tokenRoot,
  ) => con(http().post(`/api/administradores/${id}/${ruta}`), token);
  const eliminar = (id: string, token: string | null = tokenRoot) =>
    con(http().delete(`/api/administradores/${id}`), token);

  const cuerpoError = (r: { body: unknown }) => r.body as CuerpoError;

  interface Pagina {
    elementos: AdministradorRespuesta[];
    total: number;
    pagina: number;
    tamano: number;
  }
  const pagina = (r: { body: unknown }) => r.body as Pagina;

  async function leer(id: string): Promise<FilaAdministrador | undefined> {
    const filas: FilaAdministrador[] = await dataSource.query(
      `SELECT * FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    return filas[0];
  }

  const admin = (opciones: Parameters<typeof crearCuenta>[1] = {}) =>
    crearCuenta(dataSource, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
      ...opciones,
    });

  describe('HU-8.1: la lista', () => {
    it('muestra 12 administradores de más reciente a más antigua, en páginas de 10, sin eliminados, clientes ni root', async () => {
      const ids: string[] = [];
      for (let i = 0; i < 12; i++) {
        ids.push(
          (await admin({ usuario: `admin${i}`, correo: `a${i}@x.co` })).id,
        );
      }
      // admin0 es el más antiguo; admin11, el más reciente.
      for (let i = 0; i < 12; i++) {
        await dataSource.query(
          `UPDATE usuario SET fecha_creacion = now() - make_interval(mins => $2) WHERE id_usuario = $1`,
          [ids[i], 12 - i],
        );
      }
      await admin({
        usuario: 'borrado',
        eliminado: true,
        estado: EstadoUsuario.DESACTIVADO,
      });
      await crearCuenta(dataSource, { usuario: 'cliente1' });

      const primera = pagina(await listar().expect(200));
      expect(primera).toMatchObject({ total: 12, pagina: 1, tamano: 10 });
      expect(primera.elementos).toHaveLength(10);
      expect(primera.elementos.map((e) => e.usuario)).toEqual(
        Array.from({ length: 10 }, (_, i) => `admin${11 - i}`),
      );

      const segunda = pagina(await listar('?pagina=2').expect(200));
      expect(segunda.elementos.map((e) => e.usuario)).toEqual([
        'admin1',
        'admin0',
      ]);
      expect(segunda.total).toBe(12);

      const todos = [...primera.elementos, ...segunda.elementos];
      expect(todos.some((e) => e.id === idRoot)).toBe(false);
      expect(todos.some((e) => e.usuario === 'borrado')).toBe(false);
      expect(todos[0]).toMatchObject({
        correo: 'a11@x.co',
        nombreCompleto: 'Ana Pérez',
        estado: 'ACTIVO',
      });
      expect(Object.keys(todos[0]).sort()).toEqual([
        'correo',
        'estado',
        'fechaCreacion',
        'id',
        'nombreCompleto',
        'usuario',
      ]);
    });

    it('un pendiente aparece con usuario y nombre nulos, y la cuenta recién creada sale primera', async () => {
      await admin({ usuario: 'antiguo' });
      await dataSource.query(
        `UPDATE usuario SET fecha_creacion = now() - interval '1 day' WHERE usuario = 'antiguo'`,
      );
      await con(
        http().post('/api/administradores').send({ correo: 'nuevo@x.co' }),
      ).expect(201);

      const r = pagina(await listar().expect(200));
      expect(r.elementos[0]).toMatchObject({
        correo: 'nuevo@x.co',
        usuario: null,
        nombreCompleto: null,
        estado: 'PENDIENTE_REGISTRO',
      });
      expect(JSON.stringify(r)).not.toMatch(/contrasena|adm_|argon2/);
    });

    it('filtra por estado, y una página fuera de rango trae elementos vacíos con el total real', async () => {
      await admin({ usuario: 'a1' });
      await admin({ usuario: 'a2', estado: EstadoUsuario.BLOQUEADO });
      await admin({ usuario: 'a3', estado: EstadoUsuario.DESACTIVADO });
      await crearAdministradorPendiente(dataSource);

      for (const estado of [
        'ACTIVO',
        'BLOQUEADO',
        'DESACTIVADO',
        'PENDIENTE_REGISTRO',
      ]) {
        const r = pagina(await listar(`?estado=${estado}`).expect(200));
        expect(r.total).toBe(1);
        expect(r.elementos.map((e) => e.estado)).toEqual([estado]);
      }
      const fuera = pagina(await listar('?pagina=9').expect(200));
      expect(fuera).toMatchObject({ elementos: [], total: 4, pagina: 9 });
    });

    it('sin administradores devuelve una lista vacía', async () => {
      const r = pagina(await listar().expect(200));
      expect(r).toEqual({ elementos: [], total: 0, pagina: 1, tamano: 10 });
    });

    it.each([
      '?estado=ROOT',
      '?estado=activo',
      '?pagina=0',
      '?pagina=-1',
      '?pagina=abc',
      '?pagina=1.5',
      '?pagina=99999999999999999999',
      '?x=1',
    ])('la consulta %s responde 400 en español', async (consulta) => {
      const r = await listar(consulta).expect(400);
      expect(cuerpoError(r).codigo).toBe('VALIDACION');
      expect(JSON.stringify(cuerpoError(r).errores)).not.toMatch(/must be/);
      // Un solo mensaje por campo.
      const campos = (cuerpoError(r).errores ?? []).map((e) => e.campo);
      expect(new Set(campos).size).toBe(campos.length);
    });
  });

  describe('HU-8.2: desactivar', () => {
    it.each([
      ['activo', EstadoUsuario.ACTIVO],
      ['bloqueado', EstadoUsuario.BLOQUEADO],
    ])(
      'un administrador %s queda DESACTIVADO y su siguiente petición da 401 CUENTA_NO_DISPONIBLE',
      async (_n, estado) => {
        const a = await admin({ usuario: 'ana', correo: 'ana@x.co' });
        const tokenAdmin = await iniciarSesion('ana');
        await http()
          .get('/api/usuarios/yo')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .expect(200);
        if (estado === EstadoUsuario.BLOQUEADO) {
          await dataSource.query(
            `UPDATE usuario SET estado = 'BLOQUEADO', intentos_fallidos = 3 WHERE id_usuario = $1`,
            [a.id],
          );
        }

        const r = await accion('desactivar', a.id).expect(200);

        expect(r.body).toMatchObject({ id: a.id, estado: 'DESACTIVADO' });
        expect((await leer(a.id))!.estado).toBe('DESACTIVADO');
        const siguiente = await http()
          .get('/api/usuarios/yo')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .expect(401);
        expect(cuerpoError(siguiente).codigo).toBe('CUENTA_NO_DISPONIBLE');
      },
    );

    it('al iniciar sesión con la contraseña correcta ve «Esta cuenta no está disponible.» y la recuperación no envía correo', async () => {
      const a = await admin({ usuario: 'ana', correo: 'ana@x.co' });
      await accion('desactivar', a.id).expect(200);

      const login = await entrar('ana').expect(403);
      expect(cuerpoError(login)).toMatchObject({
        codigo: 'CUENTA_NO_DISPONIBLE',
        mensaje: 'Esta cuenta no está disponible.',
      });

      await http()
        .post('/api/auth/recuperar-contrasena')
        .set('X-Turnstile-Token', 'valido')
        .send({ correo: 'ana@x.co' })
        .expect(200);
      await correo.esperarPendientes();
      expect(correo.ultimoCorreo()).toBeUndefined();
    });
  });

  describe('HU-8.3: reactivar', () => {
    it('un desactivado queda ACTIVO con los intentos en 0 y vuelve a entrar, también si estaba bloqueado', async () => {
      const a = await admin({ usuario: 'ana', correo: 'ana@x.co' });
      await dataSource.query(
        `UPDATE usuario SET estado = 'BLOQUEADO', intentos_fallidos = 3 WHERE id_usuario = $1`,
        [a.id],
      );
      await accion('desactivar', a.id).expect(200);

      const r = await accion('reactivar', a.id).expect(200);

      expect(r.body).toMatchObject({ estado: 'ACTIVO' });
      expect(await leer(a.id)).toMatchObject({
        estado: 'ACTIVO',
        intentos_fallidos: 0,
      });
      await entrar('ana').expect(200);
    });
  });

  describe('HU-8.4: eliminación lógica de quien ya completó el registro', () => {
    it.each([
      EstadoUsuario.ACTIVO,
      EstadoUsuario.BLOQUEADO,
      EstadoUsuario.DESACTIVADO,
    ])(
      'un administrador %s queda eliminado y DESACTIVADO, sin acceso y fuera de la lista',
      async (estado) => {
        const a = await admin({
          usuario: 'ana',
          correo: 'ana@x.co',
          dni: '5555555555',
        });
        const tokenAdmin = await iniciarSesion('ana');
        await dataSource.query(
          `UPDATE usuario SET estado = $2 WHERE id_usuario = $1`,
          [a.id, estado],
        );

        await eliminar(a.id).expect(204);

        expect(await leer(a.id)).toMatchObject({
          eliminado: true,
          estado: 'DESACTIVADO',
          correo: 'ana@x.co',
          usuario: 'ana',
        });
        expect(pagina(await listar().expect(200)).total).toBe(0);
        const r = await http()
          .get('/api/usuarios/yo')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .expect(401);
        expect(cuerpoError(r).codigo).toBe('CUENTA_NO_DISPONIBLE');
      },
    );

    it('su correo y su documento siguen ocupados', async () => {
      const a = await admin({
        usuario: 'ana',
        correo: 'ana@x.co',
        dni: '5555555555',
      });
      await eliminar(a.id).expect(204);

      const creada = await con(
        http().post('/api/administradores').send({ correo: 'ANA@x.co' }),
      ).expect(409);
      expect(cuerpoError(creada).errores?.[0].campo).toBe('correo');

      const pendiente = await crearAdministradorPendiente(dataSource, {
        correo: 'pend@x.co',
      });
      const tokenPendiente = await iniciarSesion(
        'pend@x.co',
        pendiente.contrasena,
      );
      let peticion = con(
        http().post('/api/auth/completar-registro'),
        tokenPendiente,
      );
      for (const [k, v] of Object.entries({
        tipoDocumento: 'CEDULA_CIUDADANIA',
        dni: '5555555555',
        nombres: 'Luis',
        apellidos: 'Gómez',
        fechaNacimiento: '1990-05-20',
        paisNacimiento: 'CO',
        departamentoNacimiento: '76',
        municipioNacimiento: '76001',
        genero: 'MASCULINO',
        usuario: 'luis.g',
        contrasena: 'Clave#Nueva1',
        aceptaTratamientoDatos: 'true',
      })) {
        peticion = peticion.field(k, v);
      }
      const completar = await peticion.expect(409);
      expect(cuerpoError(completar).errores?.map((e) => e.campo)).toEqual([
        'dni',
      ]);
    });

    it('volver a eliminar, desactivar o reactivar a un eliminado responde 404', async () => {
      const a = await admin({ usuario: 'ana' });
      await eliminar(a.id).expect(204);

      await eliminar(a.id).expect(404);
      await accion('desactivar', a.id).expect(404);
      await accion('reactivar', a.id).expect(404);
    });
  });

  describe('HU-8.5: eliminación física de un pendiente', () => {
    it('la fila se borra, no puede iniciar sesión y root puede crear otro con ese correo', async () => {
      await con(
        http().post('/api/administradores').send({ correo: 'nuevo@x.co' }),
      ).expect(201);
      const [{ id_usuario: id }] = await dataSource.query<
        { id_usuario: string }[]
      >(`SELECT id_usuario FROM usuario WHERE correo = 'nuevo@x.co'`);

      await eliminar(id).expect(204);

      expect(await leer(id)).toBeUndefined();
      expect(pagina(await listar().expect(200)).total).toBe(0);
      const login = await entrar('nuevo@x.co', 'cualquiera').expect(401);
      expect(cuerpoError(login)).toMatchObject({
        codigo: 'USUARIO_NO_EXISTE',
        mensaje: 'No existe una cuenta con ese usuario o correo.',
      });
      await con(
        http().post('/api/administradores').send({ correo: 'nuevo@x.co' }),
      ).expect(201);
    });
  });

  describe('HU-8.6: transiciones inválidas e ids ajenos', () => {
    it('responde 409 CONFLICTO y no cambia nada', async () => {
      const pendiente = await crearAdministradorPendiente(dataSource);
      const activo = await admin({ usuario: 'activo1' });
      const desactivado = await admin({
        usuario: 'des1',
        estado: EstadoUsuario.DESACTIVADO,
      });

      const casos: ['desactivar' | 'reactivar', string][] = [
        ['desactivar', pendiente.id],
        ['desactivar', desactivado.id],
        ['reactivar', pendiente.id],
        ['reactivar', activo.id],
      ];
      for (const [ruta, id] of casos) {
        const antes = await leer(id);
        const r = await accion(ruta, id).expect(409);
        expect(cuerpoError(r).codigo).toBe('CONFLICTO');
        expect(await leer(id)).toEqual(antes);
      }
    });

    it('root, un cliente, un id inexistente y un id que no es UUID responden 404', async () => {
      const cliente = await crearCuenta(dataSource, { usuario: 'cliente1' });
      const ids = [
        idRoot,
        cliente.id,
        '3b1f6c3e-2f5e-4a8b-9a39-0c6f1f9d2e10',
        'no-es-uuid',
      ];
      for (const id of ids) {
        const d = await accion('desactivar', id).expect(404);
        expect(cuerpoError(d).mensaje).toBe('No se encontró el administrador.');
        await accion('reactivar', id).expect(404);
        await eliminar(id).expect(404);
      }
      expect((await leer(idRoot))!.estado).toBe('ACTIVO');
      expect(await leer(cliente.id)).toBeDefined();
    });
  });

  describe('HU-8.8: permisos', () => {
    it('cliente 403, administrador 403, sin token 401, pendiente 403 REGISTRO_PENDIENTE', async () => {
      await crearCuenta(dataSource, { usuario: 'cliente1' });
      await admin({ usuario: 'admin1' });
      const objetivo = await admin({ usuario: 'objetivo' });
      const pendiente = await crearAdministradorPendiente(dataSource);
      const tokenCliente = await iniciarSesion('cliente1');
      const tokenAdmin = await iniciarSesion('admin1');
      const tokenPendiente = await iniciarSesion(
        pendiente.correo,
        pendiente.contrasena,
      );

      const llamadas = (token: string | null) => [
        listar('', token),
        accion('desactivar', objetivo.id, token),
        accion('reactivar', objetivo.id, token),
        eliminar(objetivo.id, token),
      ];
      for (const r of await Promise.all(llamadas(tokenCliente))) {
        expect(r.status).toBe(403);
        expect(cuerpoError(r).codigo).toBe('PROHIBIDO');
      }
      for (const r of await Promise.all(llamadas(tokenAdmin))) {
        expect(r.status).toBe(403);
      }
      for (const r of await Promise.all(llamadas(null))) {
        expect(r.status).toBe(401);
      }
      for (const r of await Promise.all(llamadas(tokenPendiente))) {
        expect(r.status).toBe(403);
        expect(cuerpoError(r).codigo).toBe('REGISTRO_PENDIENTE');
      }
      const fila = (await leer(objetivo.id))!;
      expect(fila.estado).toBe('ACTIVO');
      expect(fila.eliminado).toBe(false);
    });
  });
});
