import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AlmacenamientoService,
  TAMANO_MAXIMO_BYTES,
} from '../src/almacenamiento/almacenamiento.service';
import { CaptchaService } from '../src/captcha/captcha.service';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import {
  CONTRASENA_PRUEBA,
  CuentaCreada,
  crearAdministradorPendiente,
  crearCuenta,
} from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);

type Campos = Record<string, string>;

const VALIDOS: Campos = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  dni: '1234567890',
  nombres: 'Ana María',
  apellidos: 'Pérez Gómez',
  fechaNacimiento: '1990-05-20',
  paisNacimiento: 'CO',
  departamentoNacimiento: '66',
  municipioNacimiento: '66682',
  genero: 'FEMENINO',
  usuario: 'Ana.Admin',
  contrasena: 'Clave#Nueva1',
  aceptaTratamientoDatos: 'true',
};

interface Fila {
  id_usuario: string;
  tipo: string;
  usuario: string;
  correo: string;
  contrasena_hash: string;
  estado: string;
  intentos_fallidos: number;
  tipo_documento: string | null;
  dni: string | null;
  nombres: string | null;
  genero: string | null;
  genero_otro: string | null;
  imagen_perfil: string | null;
  fecha_aceptacion_datos: Date | null;
}

describe('Completar registro de administrador (e2e, HU-7)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let correo: CorreoService;
  let carpeta: string;
  let almacenamiento: AlmacenamientoService;

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'aerolink-e2e-'));
    almacenamiento = new AlmacenamientoService(
      new ConfigService(),
      null,
      carpeta,
    );
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: () => Promise.resolve(true) })
        .overrideProvider(AlmacenamientoService)
        .useValue(almacenamiento),
    );
    dataSource = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
    correo.limpiar();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  const entrar = (identificador: string, contrasena = CONTRASENA_PRUEBA) =>
    request(app.getHttpServer())
      .post('/api/auth/iniciar-sesion')
      .set('X-Turnstile-Token', 'valido')
      .send({ identificador, contrasena });

  async function token(
    identificador: string,
    contrasena = CONTRASENA_PRUEBA,
  ): Promise<string> {
    const r = await entrar(identificador, contrasena).expect(200);
    return (r.body as { token: string }).token;
  }

  /** Un pendiente sembrado y su sesión. La temporal es `contrasena`. */
  async function pendienteConSesion(
    opciones: { correo?: string } = {},
  ): Promise<CuentaCreada & { token: string }> {
    const cuenta = await crearAdministradorPendiente(dataSource, {
      correo: 'pendiente@aerolink.com',
      contrasena: 'Temp#Inicial12345',
      ...opciones,
    });
    return { ...cuenta, token: await token(cuenta.correo, cuenta.contrasena) };
  }

  const completar = (
    tokenSesion: string | null,
    campos: Campos = {},
    imagen?: { contenido: Buffer; nombre: string },
  ) => {
    let peticion = request(app.getHttpServer()).post(
      '/api/auth/completar-registro',
    );
    if (tokenSesion) {
      peticion = peticion.set('Authorization', `Bearer ${tokenSesion}`);
    }
    for (const [clave, valor] of Object.entries({ ...VALIDOS, ...campos })) {
      if (valor !== '__omitir__') {
        peticion = peticion.field(clave, valor);
      }
    }
    if (imagen) {
      peticion = peticion.attach('imagen', imagen.contenido, imagen.nombre);
    }
    return peticion;
  };

  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;

  async function leer(id: string): Promise<Fila> {
    const filas: Fila[] = await dataSource.query(
      `SELECT * FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    // Iniciar sesión (para obtener el token) actualiza `fecha_ultima_actividad` (026, RC4):
    // no es un cambio de la petición que se prueba.
    const fila: Record<string, unknown> = { ...filas[0] };
    delete fila.fecha_ultima_actividad;
    return fila as Fila;
  }

  /** Comprueba que una petición rechazada no cambió nada de la cuenta. */
  async function sinCambios(id: string, antes: Fila) {
    const despues = await leer(id);
    expect(despues).toEqual(antes);
    expect(despues.estado).toBe('PENDIENTE_REGISTRO');
  }

  function temporalDe(html: string): string {
    const [, escapada] = /Contraseña temporal: ([^<]+)</.exec(html)!;
    return escapada.replace(/&amp;/g, '&');
  }

  describe('flujo completo (HU-7.2)', () => {
    it('root crea, el administrador entra con la temporal, completa y entra con su usuario nuevo', async () => {
      await crearCuenta(dataSource, { tipo: TipoUsuario.ROOT });
      const tokenRoot = await token('root');
      const creada = await request(app.getHttpServer())
        .post('/api/administradores')
        .set('Authorization', `Bearer ${tokenRoot}`)
        .send({ correo: 'Nuevo.Admin@Aerolink.com' })
        .expect(201);
      const id = (creada.body as { id: string }).id;
      await correo.esperarPendientes();
      const temporal = temporalDe(correo.ultimoCorreo()!.html);
      const provisional = (await leer(id)).usuario;

      const tokenAdmin = await token('nuevo.admin@aerolink.com', temporal);
      const respuesta = await completar(tokenAdmin, {
        contrasena: 'Clave#Nueva1',
      }).expect(200);

      // La sesión sigue: mismo token y usuario refrescado.
      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'fotoGuardada',
        'usuario',
      ]);
      expect(respuesta.body).toMatchObject({
        fotoGuardada: null,
        usuario: {
          id,
          tipo: 'ADMINISTRADOR',
          estado: 'ACTIVO',
          usuario: 'ana.admin',
          correo: 'nuevo.admin@aerolink.com',
          nombres: 'Ana María',
          apellidos: 'Pérez Gómez',
          imagenPerfil: null,
        },
      });
      expect(JSON.stringify(respuesta.body)).not.toContain('contrasena');

      const fila = await leer(id);
      expect(fila).toMatchObject({
        estado: 'ACTIVO',
        usuario: 'ana.admin',
        tipo_documento: 'CEDULA_CIUDADANIA',
        dni: '1234567890',
        genero: 'FEMENINO',
        intentos_fallidos: 0,
      });
      expect(fila.fecha_aceptacion_datos).toBeInstanceOf(Date);
      expect(fila.contrasena_hash.startsWith('$argon2id$')).toBe(true);

      // Con el mismo token ya puede usar lo demás.
      await request(app.getHttpServer())
        .get('/api/usuarios/yo/perfil')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);

      // La temporal y el usuario provisional ya no sirven.
      await entrar('nuevo.admin@aerolink.com', temporal).expect(401);
      await entrar(provisional, temporal).expect(401);
      await entrar(provisional, 'Clave#Nueva1').expect(401);

      // Con el usuario o el correo y la contraseña nueva, sí.
      const porUsuario = await entrar('ANA.ADMIN', 'Clave#Nueva1').expect(200);
      expect((porUsuario.body as { usuario: unknown }).usuario).toMatchObject({
        estado: 'ACTIVO',
        usuario: 'ana.admin',
      });
      const nuevoToken = await token(
        'nuevo.admin@aerolink.com',
        'Clave#Nueva1',
      );
      await request(app.getHttpServer())
        .get('/api/usuarios/yo/perfil')
        .set('Authorization', `Bearer ${nuevoToken}`)
        .expect(200);
    });

    it('guarda genero_otro solo si el género es OTRO', async () => {
      const a = await pendienteConSesion();
      await completar(a.token, {
        genero: 'OTRO',
        generoOtro: 'No binario',
      }).expect(200);
      expect(await leer(a.id)).toMatchObject({
        genero: 'OTRO',
        genero_otro: 'No binario',
      });
    });
  });

  describe('HU-7 (CC1, CC3): lugar de nacimiento y sin dirección', () => {
    interface FilaLugar {
      codigo_pais_nacimiento: string | null;
      codigo_departamento_nacimiento: string | null;
      codigo_municipio_nacimiento: string | null;
      direccion_facturacion: string | null;
    }
    const errores = (r: { body: unknown }) =>
      Object.fromEntries(
        (cuerpo(r).errores ?? []).map((e) => [e.campo, e.mensaje]),
      );

    it('activa con Colombia, departamento y municipio, y la dirección queda en null', async () => {
      const { id, token: t } = await pendienteConSesion();
      await completar(t).expect(200);
      const fila = (await leer(id)) as unknown as FilaLugar & Fila;
      expect(fila).toMatchObject({
        estado: 'ACTIVO',
        codigo_pais_nacimiento: 'CO',
        codigo_departamento_nacimiento: '66',
        codigo_municipio_nacimiento: '66682',
        direccion_facturacion: null,
      });
    });

    it('activa con otro país y guarda solo el país (también si llegan vacíos)', async () => {
      const { id, token: t } = await pendienteConSesion();
      await completar(t, {
        paisNacimiento: 'es',
        departamentoNacimiento: '',
        municipioNacimiento: '__omitir__',
      }).expect(200);
      expect((await leer(id)) as unknown as FilaLugar).toMatchObject({
        codigo_pais_nacimiento: 'ES',
        codigo_departamento_nacimiento: null,
        codigo_municipio_nacimiento: null,
        direccion_facturacion: null,
      });
    });

    it('con direccionFacturacion responde 400 «Este campo no está permitido.» y la cuenta sigue pendiente', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const r = await completar(t, {
        direccionFacturacion: 'Calle 1 # 2-3',
      }).expect(400);
      expect(errores(r)).toEqual({
        direccionFacturacion: 'Este campo no está permitido.',
      });
      await sinCambios(id, antes);
    });

    it.each([
      [
        'municipio de otro departamento',
        { departamentoNacimiento: '05' },
        { municipioNacimiento: 'Elige un municipio del departamento elegido.' },
      ],
      [
        'códigos inexistentes',
        { departamentoNacimiento: '00', municipioNacimiento: '00001' },
        {
          departamentoNacimiento: 'Elige un departamento de la lista.',
          municipioNacimiento: 'Elige un municipio del departamento elegido.',
        },
      ],
      [
        'Colombia sin municipio',
        { municipioNacimiento: '__omitir__' },
        { municipioNacimiento: 'Elige el municipio.' },
      ],
      [
        'país inexistente',
        {
          paisNacimiento: 'XK',
          departamentoNacimiento: '__omitir__',
          municipioNacimiento: '__omitir__',
        },
        { paisNacimiento: 'Elige un país de la lista.' },
      ],
      [
        'extranjero con departamento',
        { paisNacimiento: 'ES', municipioNacimiento: '__omitir__' },
        {
          departamentoNacimiento:
            'Si naciste fuera de Colombia, no elijas departamento.',
        },
      ],
    ])(
      '%s: 400 con el campo y la cuenta sigue pendiente',
      async (_nombre, cambios, esperado) => {
        const { id, token: t } = await pendienteConSesion();
        const antes = await leer(id);
        const r = await completar(t, cambios as Campos).expect(400);
        expect(cuerpo(r).codigo).toBe('VALIDACION');
        expect(errores(r)).toEqual(esperado);
        await sinCambios(id, antes);
      },
    );

    it('un lugar inválido da 400 antes que 409 aunque el documento esté repetido', async () => {
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        dni: '1234567890',
      });
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const r = await completar(t, { paisNacimiento: 'XK' }).expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
      await sinCambios(id, antes);
    });
  });

  describe('HU-7.3: usuario y documento repetidos', () => {
    it.each([
      ['un cliente', { tipo: TipoUsuario.CLIENTE }],
      ['otro administrador', { tipo: TipoUsuario.ADMINISTRADOR }],
      [
        'un administrador eliminado',
        {
          tipo: TipoUsuario.ADMINISTRADOR,
          eliminado: true,
          estado: EstadoUsuario.DESACTIVADO,
        },
      ],
    ])(
      'usuario ya usado por %s: 409 en `usuario`, sin distinguir mayúsculas',
      async (_n, opciones) => {
        await crearCuenta(dataSource, { ...opciones, usuario: 'ana.admin' });
        const { id, token: t } = await pendienteConSesion();
        const antes = await leer(id);

        const r = await completar(t, { usuario: 'ANA.Admin' }).expect(409);

        expect(cuerpo(r)).toMatchObject({
          codigo: 'DATO_REPETIDO',
          errores: [
            { campo: 'usuario', mensaje: 'Ese usuario ya está en uso.' },
          ],
        });
        await sinCambios(id, antes);
      },
    );

    it.each([
      ['otro administrador', { estado: EstadoUsuario.ACTIVO }],
      [
        'un administrador eliminado',
        { eliminado: true, estado: EstadoUsuario.DESACTIVADO },
      ],
    ])('documento de %s: 409 en `dni`', async (_n, opciones) => {
      await crearCuenta(dataSource, {
        ...opciones,
        tipo: TipoUsuario.ADMINISTRADOR,
        dni: '1234567890',
      });
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);

      const r = await completar(t).expect(409);

      expect(cuerpo(r)).toMatchObject({
        codigo: 'DATO_REPETIDO',
        errores: [
          {
            campo: 'dni',
            mensaje: 'Ya existe un administrador registrado con ese documento.',
          },
        ],
      });
      await sinCambios(id, antes);
    });

    it('informa usuario y documento repetidos a la vez', async () => {
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        usuario: 'ana.admin',
        dni: '1234567890',
      });
      const { token: t } = await pendienteConSesion();
      const r = await completar(t).expect(409);
      expect(cuerpo(r).errores?.map((e) => e.campo)).toEqual([
        'dni',
        'usuario',
      ]);
    });

    it('un documento que solo tiene un cliente se acepta', async () => {
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.CLIENTE,
        dni: '1234567890',
      });
      const { id, token: t } = await pendienteConSesion();
      await completar(t).expect(200);
      expect((await leer(id)).estado).toBe('ACTIVO');
    });

    it('un usuario reservado responde 400', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      for (const usuario of [
        'root',
        'Admin',
        'administrador',
        'adm_zzzz1234',
      ]) {
        const r = await completar(t, { usuario }).expect(400);
        expect(cuerpo(r).errores).toEqual([
          {
            campo: 'usuario',
            mensaje: 'Ese usuario no está permitido. Elige otro.',
          },
        ]);
      }
      await sinCambios(id, antes);
    });
  });

  describe('HU-7.4: contraseña', () => {
    it('una contraseña que no cumple RNF-03 responde 400 en `contrasena`', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const r = await completar(t, { contrasena: 'sinnumero' }).expect(400);
      expect(cuerpo(r).errores?.[0].campo).toBe('contrasena');
      await sinCambios(id, antes);
    });

    it('una contraseña igual a la temporal responde 400 y no guarda nada', async () => {
      const { id, token: t, contrasena } = await pendienteConSesion();
      const antes = await leer(id);
      const r = await completar(t, { contrasena }).expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'contrasena',
            mensaje: 'La contraseña nueva debe ser distinta de la temporal.',
          },
        ],
      });
      await sinCambios(id, antes);
    });
  });

  describe('HU-7.5: formato y casilla', () => {
    it.each([
      ['dni', { dni: '12' }],
      ['nombres', { nombres: '' }],
      ['apellidos', { apellidos: 'P3rez' }],
      ['fechaNacimiento', { fechaNacimiento: '2999-01-01' }],
      ['fechaNacimiento', { fechaNacimiento: '1800-01-01' }],
      ['paisNacimiento', { paisNacimiento: '' }],
      ['departamentoNacimiento', { departamentoNacimiento: '6' }],
      ['municipioNacimiento', { municipioNacimiento: '66' }],
      ['lugarNacimiento', { lugarNacimiento: 'Medellín' }],
      ['direccionFacturacion', { direccionFacturacion: 'Calle 1 # 2-3' }],
      ['genero', { genero: 'XX' }],
      ['generoOtro', { genero: 'OTRO', generoOtro: '' }],
      ['tipoDocumento', { tipoDocumento: 'PASAPORTE_X' }],
      ['usuario', { usuario: 'a' }],
    ])(
      'un %s inválido responde 400 en su campo y no guarda nada',
      async (campo, cambios) => {
        const { id, token: t } = await pendienteConSesion();
        const antes = await leer(id);
        const r = await completar(t, cambios as Campos).expect(400);
        expect(cuerpo(r)).toMatchObject({ codigo: 'VALIDACION' });
        expect(cuerpo(r).errores?.map((e) => e.campo)).toContain(campo);
        await sinCambios(id, antes);
      },
    );

    it('un menor de 18 años responde 400 en `fechaNacimiento` y la cuenta sigue pendiente', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const anio = new Date().getFullYear() - 10;
      const r = await completar(t, {
        fechaNacimiento: `${anio}-01-01`,
      }).expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'fechaNacimiento',
            mensaje:
              'Debes ser mayor de edad (18 años o más) para registrarte como administrador.',
          },
        ],
      });
      await sinCambios(id, antes);
      expect((await leer(id)).estado).toBe('PENDIENTE_REGISTRO');
    });

    it.each([['false'], ['__omitir__']])(
      'la casilla de tratamiento de datos (%s) es obligatoria',
      async (valor) => {
        const { id, token: t } = await pendienteConSesion();
        const antes = await leer(id);
        const r = await completar(t, { aceptaTratamientoDatos: valor }).expect(
          400,
        );
        expect(cuerpo(r).errores?.map((e) => e.campo)).toEqual([
          'aceptaTratamientoDatos',
        ]);
        await sinCambios(id, antes);
      },
    );

    it('rechaza `correo` y `suscritoNoticias`: no existen en este formulario', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const r = await completar(t, {
        correo: 'otro@correo.co',
        suscritoNoticias: 'true',
      }).expect(400);
      expect(
        cuerpo(r)
          .errores?.map((e) => e.campo)
          .sort(),
      ).toEqual(['correo', 'suscritoNoticias']);
      await sinCambios(id, antes);
    });
  });

  describe('HU-7.6: imagen', () => {
    it('un archivo que no es imagen responde 400 ARCHIVO_INVALIDO y no completa el registro', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const r = await completar(
        t,
        {},
        {
          contenido: Buffer.from('<?php echo 1;'),
          nombre: 'a.png',
        },
      ).expect(400);
      expect(cuerpo(r).codigo).toBe('ARCHIVO_INVALIDO');
      await sinCambios(id, antes);
    });

    it('una imagen de más de 2 MB responde 413 CARGA_DEMASIADO_GRANDE', async () => {
      const { id, token: t } = await pendienteConSesion();
      const antes = await leer(id);
      const grande = Buffer.concat([
        PNG,
        Buffer.alloc(TAMANO_MAXIMO_BYTES + 1 - PNG.length),
      ]);
      const r = await completar(
        t,
        {},
        {
          contenido: grande,
          nombre: 'grande.png',
        },
      ).expect(413);
      expect(cuerpo(r).codigo).toBe('CARGA_DEMASIADO_GRANDE');
      await sinCambios(id, antes);
    });

    it('una imagen válida se guarda y se enlaza a la cuenta', async () => {
      const { id, token: t } = await pendienteConSesion();
      const r = await completar(
        t,
        {},
        { contenido: PNG, nombre: 'yo.png' },
      ).expect(200);
      const fila = await leer(id);
      expect(r.body).toMatchObject({
        fotoGuardada: true,
        usuario: { imagenPerfil: fila.imagen_perfil },
      });
      expect(fila.imagen_perfil).toMatch(
        /\/archivos\/perfiles\/[0-9a-f-]{36}\.png$/,
      );
      const nombre = (fila.imagen_perfil as string).split('/').pop() as string;
      expect(existsSync(join(carpeta, 'perfiles', nombre))).toBe(true);
    });

    it('si falla el almacenamiento, la cuenta queda activa sin foto y fotoGuardada es false', async () => {
      jest
        .spyOn(almacenamiento, 'guardarImagenPerfil')
        .mockRejectedValue(new Error('almacenamiento caído'));
      const { id, token: t } = await pendienteConSesion();

      const r = await completar(
        t,
        {},
        { contenido: PNG, nombre: 'yo.png' },
      ).expect(200);

      expect(r.body).toMatchObject({
        fotoGuardada: false,
        usuario: { estado: 'ACTIVO', imagenPerfil: null },
      });
      const fila = await leer(id);
      expect(fila.estado).toBe('ACTIVO');
      expect(fila.imagen_perfil).toBeNull();
    });
  });

  describe('HU-7.7: una sola vez y solo para administradores', () => {
    it('el doble envío (uno tras otro) responde 409 CONFLICTO y no cambia lo guardado', async () => {
      const { id, token: t } = await pendienteConSesion();
      await completar(t).expect(200);
      const despuesDelPrimero = await leer(id);

      const r = await completar(t, {
        usuario: 'otro.usuario',
        contrasena: 'Otra#Clave99',
      }).expect(409);

      expect(cuerpo(r).codigo).toBe('CONFLICTO');
      expect(await leer(id)).toEqual(despuesDelPrimero);
    });

    it('dos envíos simultáneos: uno activa la cuenta y el otro recibe 409', async () => {
      const { id, token: t } = await pendienteConSesion();

      const [a, b] = await Promise.all([
        completar(t, { usuario: 'primero.admin' }),
        completar(t, { usuario: 'segundo.admin' }),
      ]);

      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const ganador = a.status === 200 ? 'primero.admin' : 'segundo.admin';
      expect((await leer(id)).usuario).toBe(ganador);
    });

    it('un administrador ACTIVO responde 409 y no cambia nada', async () => {
      const activo = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
        usuario: 'activo1',
      });
      const antes = await leer(activo.id);
      const r = await completar(await token('activo1')).expect(409);
      expect(cuerpo(r).codigo).toBe('CONFLICTO');
      expect(await leer(activo.id)).toEqual(antes);
    });

    it('un cliente y root responden 403 PROHIBIDO; sin token, 401', async () => {
      await crearCuenta(dataSource, { usuario: 'cliente1' });
      await crearCuenta(dataSource, { tipo: TipoUsuario.ROOT });

      for (const usuario of ['cliente1', 'root']) {
        const r = await completar(await token(usuario)).expect(403);
        expect(cuerpo(r).codigo).toBe('PROHIBIDO');
      }
      await completar(null).expect(401);
      const filas = await dataSource.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM usuario WHERE lower(usuario) = 'ana.admin'`,
      );
      expect(filas[0].total).toBe(0);
    });

    it('un pendiente puede usar `yo`, renovar y completar, pero no el perfil', async () => {
      const { token: t } = await pendienteConSesion();
      const auth = { Authorization: `Bearer ${t}` };
      await request(app.getHttpServer())
        .get('/api/usuarios/yo')
        .set(auth)
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/auth/renovar')
        .set(auth)
        .expect(200);
      const perfil = await request(app.getHttpServer())
        .get('/api/usuarios/yo/perfil')
        .set(auth)
        .expect(403);
      expect(cuerpo(perfil).codigo).toBe('REGISTRO_PENDIENTE');
    });

    it('no pide CAPTCHA', async () => {
      const { token: t } = await pendienteConSesion();
      // `completar` nunca envía X-Turnstile-Token.
      await completar(t).expect(200);
    });
  });
});
