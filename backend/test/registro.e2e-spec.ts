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
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { verificar } from '../src/common/seguridad/contrasenas';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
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
  direccionFacturacion: 'Calle 1 # 2-3',
  genero: 'FEMENINO',
  correo: 'ana@correo.co',
  usuario: 'ana.p',
  contrasena: 'Clave#Segura1',
  suscritoNoticias: 'false',
  aceptaTratamientoDatos: 'true',
};

interface Fila {
  tipo: string;
  usuario: string;
  correo: string;
  contrasena_hash: string;
  estado: string;
  intentos_fallidos: number;
  tipo_documento: string;
  dni: string;
  nombres: string;
  fecha_nacimiento: string | Date;
  genero: string;
  genero_otro: string | null;
  imagen_perfil: string | null;
  fecha_aceptacion_datos: Date;
  suscrito_noticias: boolean;
}

describe('Registro de cliente (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let carpeta: string;
  let almacenamiento: AlmacenamientoService;
  const verificarCaptcha = jest.fn<Promise<boolean>, [string]>();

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
        .useValue({ verificar: verificarCaptcha })
        .overrideProvider(AlmacenamientoService)
        .useValue(almacenamiento),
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

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  const registrar = (
    campos: Campos = {},
    opciones: {
      captcha?: string | null;
      imagen?: { contenido: Buffer; nombre: string };
    } = {},
  ) => {
    let peticion = request(app.getHttpServer()).post('/api/auth/registro');
    const captcha =
      opciones.captcha === undefined ? 'valido' : opciones.captcha;
    if (captcha !== null) {
      peticion = peticion.set('X-Turnstile-Token', captcha);
    }
    const todos: Campos = { ...VALIDOS, ...campos };
    for (const [clave, valor] of Object.entries(todos)) {
      if (valor !== '__omitir__') {
        peticion = peticion.field(clave, valor);
      }
    }
    if (opciones.imagen) {
      peticion = peticion.attach(
        'imagen',
        opciones.imagen.contenido,
        opciones.imagen.nombre,
      );
    }
    return peticion;
  };

  const omitir = '__omitir__';
  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;
  const total = async (): Promise<number> => {
    const filas: { n: string }[] = await dataSource.query(
      `SELECT count(*) AS n FROM usuario`,
    );
    return Number(filas[0].n);
  };
  const fila = async (usuario: string): Promise<Fila> => {
    const filas: Fila[] = await dataSource.query(
      `SELECT u.*, c.suscrito_noticias FROM usuario u
         LEFT JOIN cliente c ON c.id_cliente = u.id_usuario
        WHERE u.usuario = $1`,
      [usuario],
    );
    return filas[0];
  };

  describe('HU-1.1: registro correcto', () => {
    it('crea un CLIENTE ACTIVO con los datos normalizados y deja la sesión iniciada', async () => {
      const r = await registrar({
        dni: ' 1234-5678 90',
        correo: '  Ana@Correo.CO ',
        usuario: ' Ana.P ',
        nombres: '  Ana María ',
      }).expect(201);

      const f = await fila('ana.p');
      expect(f).toMatchObject({
        tipo: 'CLIENTE',
        estado: 'ACTIVO',
        usuario: 'ana.p',
        correo: 'ana@correo.co',
        dni: '1234567890',
        tipo_documento: 'CEDULA_CIUDADANIA',
        nombres: 'Ana María',
        intentos_fallidos: 0,
        genero: 'FEMENINO',
        genero_otro: null,
        imagen_perfil: null,
        suscrito_noticias: false,
      });
      expect(f.contrasena_hash).toMatch(/^\$argon2id\$/);
      expect(await verificar(f.contrasena_hash, 'Clave#Segura1')).toBe(true);
      expect(f.fecha_aceptacion_datos).toBeInstanceOf(Date);
      expect(Date.now() - f.fecha_aceptacion_datos.getTime()).toBeLessThan(
        60_000,
      );

      expect(r.body).toMatchObject({
        usuario: {
          usuario: 'ana.p',
          correo: 'ana@correo.co',
          tipo: 'CLIENTE',
          estado: 'ACTIVO',
        },
        fotoGuardada: null,
      });
      const { token, expiraEn } = r.body as { token: string; expiraEn: string };
      expect(new Date(expiraEn).getTime()).toBeGreaterThan(Date.now());

      // Queda autenticado: el token sirve de inmediato.
      const yo = await request(app.getHttpServer())
        .get('/api/usuarios/yo')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(yo.body).toMatchObject({ usuario: 'ana.p', tipo: 'CLIENTE' });
    });

    it('la respuesta nunca trae el hash ni la contraseña', async () => {
      const r = await registrar().expect(201);
      expect(JSON.stringify(r.body)).not.toMatch(/hash|argon2|Clave#/i);
    });

    it('guarda la suscripción según la casilla', async () => {
      await registrar({ suscritoNoticias: 'true' }).expect(201);
      expect((await fila('ana.p')).suscrito_noticias).toBe(true);
    });

    it('sin la casilla de noticias queda sin suscripción', async () => {
      await registrar({ suscritoNoticias: omitir }).expect(201);
      expect((await fila('ana.p')).suscrito_noticias).toBe(false);
    });

    it('género «Otro» guarda el texto libre', async () => {
      await registrar({ genero: 'OTRO', generoOtro: ' Fluido ' }).expect(201);
      expect(await fila('ana.p')).toMatchObject({
        genero: 'OTRO',
        genero_otro: 'Fluido',
      });
    });

    it('guarda el documento en mayúsculas, sin espacios ni guiones', async () => {
      await registrar({ tipoDocumento: 'PASAPORTE', dni: 'ab-12 34cd' }).expect(
        201,
      );
      expect((await fila('ana.p')).dni).toBe('AB1234CD');
    });

    it('un menor de 18 años puede registrarse', async () => {
      const anio = new Date().getFullYear() - 10;
      await registrar({ fechaNacimiento: `${anio}-01-01` }).expect(201);
    });
  });

  describe('HU-1 (CC1): lugar de nacimiento', () => {
    interface FilaLugar {
      pais: string | null;
      dep: string | null;
      mun: string | null;
      dir: string | null;
    }
    const lugar = async (usuario = 'ana.p'): Promise<FilaLugar> => {
      const filas: FilaLugar[] = await dataSource.query(
        `SELECT codigo_pais_nacimiento AS pais, codigo_departamento_nacimiento AS dep,
                codigo_municipio_nacimiento AS mun, direccion_facturacion AS dir
           FROM usuario WHERE usuario = $1`,
        [usuario],
      );
      return filas[0];
    };
    const errores = (r: { body: unknown }) =>
      Object.fromEntries(
        (cuerpo(r).errores ?? []).map((e) => [e.campo, e.mensaje]),
      );

    it('Colombia con departamento y municipio válidos guarda los tres códigos', async () => {
      await registrar().expect(201);
      expect(await lugar()).toEqual({
        pais: 'CO',
        dep: '66',
        mun: '66682',
        dir: 'Calle 1 # 2-3',
      });
    });

    it('el país se pasa a mayúsculas', async () => {
      await registrar({ paisNacimiento: ' co ' }).expect(201);
      expect((await lugar()).pais).toBe('CO');
    });

    it('un país extranjero se guarda con departamento y municipio en null (también si llegan vacíos)', async () => {
      await registrar({
        paisNacimiento: 'ES',
        departamentoNacimiento: '',
        municipioNacimiento: omitir,
      }).expect(201);
      expect(await lugar()).toMatchObject({
        pais: 'ES',
        dep: null,
        mun: null,
      });
    });

    it('Colombia sin departamento ni municipio da 400 con los dos campos y no crea la cuenta', async () => {
      const r = await registrar({
        departamentoNacimiento: omitir,
        municipioNacimiento: omitir,
      }).expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
      expect(errores(r)).toEqual({
        departamentoNacimiento: 'Elige el departamento.',
        municipioNacimiento: 'Elige el municipio.',
      });
      expect(await total()).toBe(0);
    });

    it('Colombia sin municipio da 400 en municipioNacimiento', async () => {
      const r = await registrar({ municipioNacimiento: omitir }).expect(400);
      expect(errores(r)).toEqual({
        municipioNacimiento: 'Elige el municipio.',
      });
      expect(await total()).toBe(0);
    });

    it('un municipio de otro departamento da 400 y no crea la cuenta', async () => {
      const r = await registrar({ departamentoNacimiento: '05' }).expect(400);
      expect(errores(r)).toEqual({
        municipioNacimiento: 'Elige un municipio del departamento elegido.',
      });
      expect(await total()).toBe(0);
    });

    it('un departamento o municipio con formato correcto pero inexistente da 400', async () => {
      const r = await registrar({
        departamentoNacimiento: '00',
        municipioNacimiento: '00001',
      }).expect(400);
      expect(errores(r)).toEqual({
        departamentoNacimiento: 'Elige un departamento de la lista.',
        municipioNacimiento: 'Elige un municipio del departamento elegido.',
      });
      expect(await total()).toBe(0);
    });

    it('un país inexistente da 400 en paisNacimiento', async () => {
      const r = await registrar({
        paisNacimiento: 'XK',
        departamentoNacimiento: omitir,
        municipioNacimiento: omitir,
      }).expect(400);
      expect(errores(r)).toEqual({
        paisNacimiento: 'Elige un país de la lista.',
      });
      expect(await total()).toBe(0);
    });

    it('sin país da 400 en paisNacimiento', async () => {
      const r = await registrar({ paisNacimiento: omitir }).expect(400);
      expect(errores(r).paisNacimiento).toBe('Elige un país de la lista.');
    });

    it('un extranjero con departamento o con municipio da 400 y no crea la cuenta', async () => {
      const r = await registrar({ paisNacimiento: 'ES' }).expect(400);
      expect(errores(r)).toEqual({
        departamentoNacimiento:
          'Si naciste fuera de Colombia, no elijas departamento.',
        municipioNacimiento:
          'Si naciste fuera de Colombia, no elijas municipio.',
      });
      expect(await total()).toBe(0);
    });

    it('el campo antiguo lugarNacimiento ya no se acepta', async () => {
      const r = await registrar({ lugarNacimiento: 'Medellín' }).expect(400);
      expect(errores(r).lugarNacimiento).toBe('Este campo no está permitido.');
    });

    it('un lugar inválido da 400 antes que 409 aunque el documento esté repetido', async () => {
      await crearCuenta(dataSource, { dni: '1234567890' });
      const r = await registrar({
        paisNacimiento: 'ES',
        departamentoNacimiento: '66',
      }).expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
      expect(errores(r).dni).toBeUndefined();
    });
  });

  describe('HU-1.2: CAPTCHA', () => {
    it.each([
      ['ausente', null],
      ['rechazado', 'malo'],
    ])(
      'con CAPTCHA %s responde 400 CAPTCHA_INVALIDO, no crea nada y no revisa la unicidad',
      async (_nombre, captcha) => {
        await crearCuenta(dataSource, {
          correo: 'ana@correo.co',
          usuario: 'ana.p',
        });
        const antes = await total();
        const r = await registrar({}, { captcha }).expect(400);
        expect(cuerpo(r)).toMatchObject({
          estadoHttp: 400,
          codigo: 'CAPTCHA_INVALIDO',
        });
        // Si hubiera revisado la unicidad, habría respondido 409.
        expect(cuerpo(r).errores).toBeUndefined();
        expect(await total()).toBe(antes);
      },
    );
  });

  describe('HU-1.3: datos repetidos', () => {
    it('correo repetido (sin distinguir mayúsculas) responde 409 nombrando el campo', async () => {
      await crearCuenta(dataSource, { correo: 'ana@correo.co' });
      const r = await registrar({ correo: 'ANA@Correo.co' }).expect(409);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 409,
        codigo: 'DATO_REPETIDO',
        errores: [{ campo: 'correo' }],
      });
      expect(await total()).toBe(1);
    });

    it('usuario repetido (sin distinguir mayúsculas) responde 409', async () => {
      await crearCuenta(dataSource, { usuario: 'ana.p' });
      const r = await registrar({ usuario: 'ANA.P' }).expect(409);
      expect(cuerpo(r).errores).toEqual([
        { campo: 'usuario', mensaje: 'Ese usuario ya está en uso.' },
      ]);
    });

    it('usa el correo de una cuenta de cualquier tipo, también eliminada', async () => {
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        correo: 'ana@correo.co',
        eliminado: true,
      });
      const r = await registrar().expect(409);
      expect(cuerpo(r).errores).toMatchObject([{ campo: 'correo' }]);
    });

    it('documento repetido de otro cliente responde 409', async () => {
      await crearCuenta(dataSource, { dni: '1234567890' });
      const r = await registrar().expect(409);
      expect(cuerpo(r).errores).toMatchObject([{ campo: 'dni' }]);
    });

    it('informa todos los datos repetidos a la vez', async () => {
      await crearCuenta(dataSource, {
        dni: '1234567890',
        correo: 'ana@correo.co',
        usuario: 'ana.p',
      });
      const r = await registrar().expect(409);
      expect(cuerpo(r).errores?.map((e) => e.campo)).toEqual([
        'dni',
        'correo',
        'usuario',
      ]);
    });

    it('un documento que solo usa un administrador sí se acepta', async () => {
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        dni: '1234567890',
      });
      await registrar().expect(201);
    });

    it('el mismo número con otro tipo de documento se acepta', async () => {
      await crearCuenta(dataSource, { dni: '1234567890' });
      await registrar({ tipoDocumento: 'OTRO', dni: '1234567890' }).expect(201);
    });

    it('dos registros simultáneos con los mismos datos: uno gana y el otro recibe 409', async () => {
      const respuestas = await Promise.all([registrar(), registrar()]);
      const estados = respuestas.map((r) => r.status).sort();
      expect(estados).toEqual([201, 409]);
      expect(await total()).toBe(1);
    });
  });

  describe('HU-1.4: formato inválido', () => {
    it.each([
      ['dni', { dni: '123' }, 'dni'],
      [
        'dni de pasaporte con símbolos',
        { tipoDocumento: 'PASAPORTE', dni: 'AB_123' },
        'dni',
      ],
      ['tipoDocumento', { tipoDocumento: 'LICENCIA' }, 'tipoDocumento'],
      ['nombres', { nombres: 'Ana3' }, 'nombres'],
      ['nombres vacíos', { nombres: '   ' }, 'nombres'],
      ['apellidos', { apellidos: '<b>' }, 'apellidos'],
      ['fecha futura', { fechaNacimiento: '2999-01-01' }, 'fechaNacimiento'],
      [
        'fecha de hace 121 años',
        { fechaNacimiento: '1800-01-01' },
        'fechaNacimiento',
      ],
      ['fecha imposible', { fechaNacimiento: '2000-02-30' }, 'fechaNacimiento'],
      [
        'fecha en otro formato',
        { fechaNacimiento: '20/05/1990' },
        'fechaNacimiento',
      ],
      ['país', { paisNacimiento: 'ABC' }, 'paisNacimiento'],
      [
        'departamento',
        { departamentoNacimiento: '6' },
        'departamentoNacimiento',
      ],
      ['municipio', { municipioNacimiento: '66' }, 'municipioNacimiento'],
      ['dirección', { direccionFacturacion: 'abc' }, 'direccionFacturacion'],
      ['género', { genero: 'XYZ' }, 'genero'],
      ['género otro sin texto', { genero: 'OTRO' }, 'generoOtro'],
      [
        'género otro muy largo',
        { genero: 'OTRO', generoOtro: 'x'.repeat(41) },
        'generoOtro',
      ],
      ['correo', { correo: 'no-es-correo' }, 'correo'],
      ['usuario corto', { usuario: 'ab' }, 'usuario'],
      ['usuario con símbolos', { usuario: 'ana p!' }, 'usuario'],
      ['usuario reservado', { usuario: 'Admin' }, 'usuario'],
      ['usuario provisional', { usuario: 'adm_ab12cd34' }, 'usuario'],
      ['contraseña débil', { contrasena: 'clave' }, 'contrasena'],
      ['contraseña sin especial', { contrasena: 'ClaveSegura1' }, 'contrasena'],
      [
        'noticias inválido',
        { suscritoNoticias: 'tal vez' },
        'suscritoNoticias',
      ],
      ['campo ausente', { nombres: omitir }, 'nombres'],
    ])(
      '%s responde 400 VALIDACION con el mensaje del campo y no crea nada',
      async (_nombre, cambios, campo) => {
        const r = await registrar(cambios).expect(400);
        expect(cuerpo(r)).toMatchObject({
          estadoHttp: 400,
          codigo: 'VALIDACION',
        });
        const errores = cuerpo(r).errores ?? [];
        const delCampo = errores.filter((e) => e.campo === campo);
        expect(delCampo.length).toBeGreaterThan(0);
        for (const e of delCampo) {
          expect(e.mensaje).toMatch(/^[A-ZÁÉÍÓÚÑ¿]/);
          expect(e.mensaje).not.toBe('El valor no es válido.');
        }
        expect(await total()).toBe(0);
      },
    );

    it('rechaza un campo que el DTO no declara', async () => {
      const r = await registrar({ tipo: 'ROOT' }).expect(400);
      expect(cuerpo(r).errores).toEqual([
        { campo: 'tipo', mensaje: 'Este campo no está permitido.' },
      ]);
      expect(await total()).toBe(0);
    });

    it('informa todos los campos inválidos de una vez', async () => {
      const r = await registrar({ dni: '1', correo: 'x', usuario: 'a' }).expect(
        400,
      );
      expect(cuerpo(r).errores?.map((e) => e.campo)).toEqual(
        expect.arrayContaining(['dni', 'correo', 'usuario']),
      );
    });

    it('las validaciones corren antes que la unicidad: un dato inválido no revela repetidos', async () => {
      await crearCuenta(dataSource, { correo: 'ana@correo.co' });
      await registrar({ usuario: 'a' }).expect(400);
    });
  });

  describe('HU-1.5: tratamiento de datos', () => {
    it.each([
      ['false', 'false'],
      ['ausente', omitir],
      ['con otro valor', 'si'],
    ])('con la casilla %s responde 400 y no crea nada', async (_n, valor) => {
      const r = await registrar({ aceptaTratamientoDatos: valor }).expect(400);
      expect(cuerpo(r).errores).toEqual([
        {
          campo: 'aceptaTratamientoDatos',
          mensaje: 'Debes aceptar el tratamiento de tus datos personales.',
        },
      ]);
      expect(await total()).toBe(0);
    });
  });

  describe('HU-1.6: imagen inválida', () => {
    it('un archivo que no es imagen (aunque se llame .png) responde 400 ARCHIVO_INVALIDO sin crear la cuenta', async () => {
      const r = await registrar(
        {},
        {
          imagen: { contenido: Buffer.from('<?php echo 1;'), nombre: 'a.png' },
        },
      ).expect(400);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 400,
        codigo: 'ARCHIVO_INVALIDO',
        mensaje: 'El archivo debe ser una imagen JPG, PNG o WebP.',
      });
      expect(await total()).toBe(0);
    });

    it('un archivo de más de 2 MB responde 413 CARGA_DEMASIADO_GRANDE en el formato único', async () => {
      const grande = Buffer.concat([
        PNG,
        Buffer.alloc(TAMANO_MAXIMO_BYTES + 1 - PNG.length),
      ]);
      expect(grande.length).toBe(TAMANO_MAXIMO_BYTES + 1);
      const r = await registrar(
        {},
        { imagen: { contenido: grande, nombre: 'grande.png' } },
      ).expect(413);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 413,
        codigo: 'CARGA_DEMASIADO_GRANDE',
        ruta: '/api/auth/registro',
      });
      expect(cuerpo(r).mensaje).toMatch(/tamaño/);
      expect(await total()).toBe(0);
    });

    it('un archivo de exactamente 2 MB se acepta', async () => {
      const justo = Buffer.concat([
        PNG,
        Buffer.alloc(TAMANO_MAXIMO_BYTES - PNG.length),
      ]);
      const r = await registrar(
        {},
        { imagen: { contenido: justo, nombre: 'justo.png' } },
      ).expect(201);
      expect((r.body as { fotoGuardada: boolean }).fotoGuardada).toBe(true);
    });

    it('con CAPTCHA inválido no se procesa el archivo: 400 CAPTCHA_INVALIDO aunque pese de más', async () => {
      const grande = Buffer.concat([
        PNG,
        Buffer.alloc(TAMANO_MAXIMO_BYTES + 1 - PNG.length),
      ]);
      const r = await registrar(
        {},
        {
          captcha: 'malo',
          imagen: { contenido: grande, nombre: 'grande.png' },
        },
      ).expect(400);
      expect(cuerpo(r).codigo).toBe('CAPTCHA_INVALIDO');
    });
  });

  describe('HU-1.7: foto', () => {
    it('con una imagen válida la guarda y la enlaza a la cuenta', async () => {
      const r = await registrar(
        {},
        { imagen: { contenido: PNG, nombre: 'yo.png' } },
      ).expect(201);
      expect((r.body as { fotoGuardada: boolean }).fotoGuardada).toBe(true);
      const f = await fila('ana.p');
      expect(f.imagen_perfil).toMatch(
        /^http:\/\/localhost:3000\/archivos\/perfiles\/[0-9a-f-]{36}\.png$/,
      );
      // La respuesta ya trae la URL guardada (la barra superior la usa sin recargar).
      expect(
        (r.body as { usuario: { imagenPerfil: string } }).usuario.imagenPerfil,
      ).toBe(f.imagen_perfil);
      const nombre = (f.imagen_perfil as string).split('/').pop() as string;
      expect(existsSync(join(carpeta, 'perfiles', nombre))).toBe(true);
    });

    it('si falla el almacenamiento, la cuenta queda creada sin foto y la sesión iniciada', async () => {
      jest
        .spyOn(almacenamiento, 'guardarImagenPerfil')
        .mockRejectedValue(new Error('almacenamiento caído'));
      const r = await registrar(
        {},
        { imagen: { contenido: PNG, nombre: 'yo.png' } },
      ).expect(201);
      expect(r.body).toMatchObject({ fotoGuardada: false });
      expect((await fila('ana.p')).imagen_perfil).toBeNull();
      const { token } = r.body as { token: string };
      await request(app.getHttpServer())
        .get('/api/usuarios/yo')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });
  });

  describe('cuerpo JSON en lugar de multipart', () => {
    it('un JSON incompleto responde 400 VALIDACION y no 500', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/registro')
        .set('X-Turnstile-Token', 'valido')
        .send({ correo: 'a@b.co' })
        .expect(400);
    });
  });
});
