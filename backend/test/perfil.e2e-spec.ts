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
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { CuentaCreada, crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);
const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(64),
]);

type Campos = Record<string, string>;

const VALIDOS: Campos = {
  nombres: 'Camila',
  apellidos: 'Rojas',
  lugarNacimiento: 'Bogotá',
  direccionFacturacion: 'Carrera 7 # 40-62',
  genero: 'FEMENINO',
  correo: 'camila@correo.co',
};

interface Fila {
  nombres: string;
  apellidos: string;
  lugar_nacimiento: string;
  direccion_facturacion: string;
  genero: string;
  genero_otro: string | null;
  correo: string;
  imagen_perfil: string | null;
  tipo_documento: string;
  dni: string;
  usuario: string;
  estado: string;
  contrasena_hash: string;
}

describe('Editar perfil (e2e, HU-4)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let carpeta: string;
  let almacenamiento: AlmacenamientoService;

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'aerolink-e2e-perfil-'));
    almacenamiento = new AlmacenamientoService(
      new ConfigService(),
      null,
      carpeta,
    );
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(AlmacenamientoService)
        .useValue(almacenamiento),
    );
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  const obtener = (cuenta: CuentaCreada) =>
    request(app.getHttpServer())
      .get('/api/usuarios/yo/perfil')
      .set('Authorization', `Bearer ${firmarToken(cuenta.id)}`);

  const guardar = (
    cuenta: CuentaCreada,
    campos: Campos = {},
    imagen?: { contenido: Buffer; nombre: string },
  ) => {
    let peticion = request(app.getHttpServer())
      .put('/api/usuarios/yo/perfil')
      .set('Authorization', `Bearer ${firmarToken(cuenta.id)}`);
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
  const fila = async (id: string): Promise<Fila> => {
    const filas: Fila[] = await dataSource.query(
      `SELECT * FROM usuario WHERE id_usuario = $1`,
      [id],
    );
    return filas[0];
  };
  const nombreDe = (url: string) => url.split('/').pop() as string;
  const enDisco = (url: string) =>
    existsSync(join(carpeta, 'perfiles', nombreDe(url)));

  /** Deja una imagen guardada en el disco y enlazada a la cuenta. */
  const sembrarImagen = async (cuenta: CuentaCreada): Promise<string> => {
    const { url } = await almacenamiento.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    await dataSource.query(
      `UPDATE usuario SET imagen_perfil = $1 WHERE id_usuario = $2`,
      [url, cuenta.id],
    );
    return url;
  };

  describe('HU-4.1: ver el perfil', () => {
    it('un cliente ve sus datos, los bloqueados incluidos, sin el hash', async () => {
      const c = await crearCuenta(dataSource, {
        dni: '1088452310',
        suscrito: true,
      });
      const r = await obtener(c).expect(200);
      expect(r.body).toEqual({
        tipoDocumento: 'CEDULA_CIUDADANIA',
        dni: '1088452310',
        nombres: 'Ana',
        apellidos: 'Pérez',
        fechaNacimiento: '1990-05-20',
        lugarNacimiento: 'Medellín',
        direccionFacturacion: 'Calle 1 # 2-3',
        genero: 'FEMENINO',
        generoOtro: null,
        correo: c.correo,
        usuario: c.usuario,
        imagenPerfil: null,
        suscritoNoticias: true,
      });
      expect(JSON.stringify(r.body)).not.toMatch(/hash|argon2/i);
    });

    it('un administrador ACTIVO recibe 200 con suscritoNoticias en null', async () => {
      const a = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const r = await obtener(a).expect(200);
      expect(r.body).toMatchObject({
        nombres: 'Ana',
        usuario: a.usuario,
        suscritoNoticias: null,
      });
    });

    it('sin token responde 401', async () => {
      await request(app.getHttpServer())
        .get('/api/usuarios/yo/perfil')
        .expect(401);
    });
  });

  describe('HU-4.2: guardar cambios válidos', () => {
    it('guarda los campos editables, el correo en minúsculas, y deja intactos los no editables', async () => {
      const c = await crearCuenta(dataSource, { dni: '1088452310' });
      const antes = await fila(c.id);
      const r = await guardar(c, {
        nombres: '  Camila Andrea ',
        correo: '  Camila.Nueva@Correo.CO ',
      }).expect(200);
      expect(r.body).toMatchObject({
        nombres: 'Camila Andrea',
        apellidos: 'Rojas',
        correo: 'camila.nueva@correo.co',
        lugarNacimiento: 'Bogotá',
        direccionFacturacion: 'Carrera 7 # 40-62',
      });
      const despues = await fila(c.id);
      expect(despues).toMatchObject({
        nombres: 'Camila Andrea',
        correo: 'camila.nueva@correo.co',
        dni: '1088452310',
        usuario: c.usuario,
        tipo_documento: antes.tipo_documento,
        estado: 'ACTIVO',
        contrasena_hash: antes.contrasena_hash,
      });
      expect(JSON.stringify(r.body)).not.toMatch(/hash|argon2/i);
    });

    it('«Otro» guarda el texto libre y otro género lo deja en NULL', async () => {
      const c = await crearCuenta(dataSource);
      await guardar(c, { genero: 'OTRO', generoOtro: ' Fluido ' }).expect(200);
      expect(await fila(c.id)).toMatchObject({
        genero: 'OTRO',
        genero_otro: 'Fluido',
      });
      await guardar(c, { genero: 'MASCULINO', generoOtro: 'Ignorado' }).expect(
        200,
      );
      expect(await fila(c.id)).toMatchObject({
        genero: 'MASCULINO',
        genero_otro: null,
      });
    });

    it('cambiar el correo solo en mayúsculas no cuenta como correo nuevo', async () => {
      const c = await crearCuenta(dataSource, { correo: 'ana@correo.co' });
      await guardar(c, { correo: 'ANA@Correo.co' }).expect(200);
      expect((await fila(c.id)).correo).toBe('ana@correo.co');
    });

    it('un administrador ACTIVO también guarda su perfil', async () => {
      const a = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const r = await guardar(a, { nombres: 'Mateo' }).expect(200);
      expect(r.body).toMatchObject({
        nombres: 'Mateo',
        suscritoNoticias: null,
      });
      expect((await fila(a.id)).nombres).toBe('Mateo');
    });
  });

  describe('HU-4.3: correo repetido', () => {
    it.each([
      ['un cliente', TipoUsuario.CLIENTE],
      ['un administrador', TipoUsuario.ADMINISTRADOR],
      ['root', TipoUsuario.ROOT],
    ])(
      'si lo usa %s (sin distinguir mayúsculas) responde 409 DATO_REPETIDO en correo y no guarda nada',
      async (_n, tipo) => {
        await crearCuenta(dataSource, { tipo, correo: 'tomado@correo.co' });
        const c = await crearCuenta(dataSource);
        const antes = await fila(c.id);
        const r = await guardar(
          c,
          { nombres: 'Otro', correo: 'TOMADO@correo.co' },
          { contenido: PNG, nombre: 'yo.png' },
        ).expect(409);
        expect(cuerpo(r)).toMatchObject({
          estadoHttp: 409,
          codigo: 'DATO_REPETIDO',
          errores: [
            { campo: 'correo', mensaje: 'Ese correo ya está registrado.' },
          ],
        });
        const despues = await fila(c.id);
        expect(despues.nombres).toBe(antes.nombres);
        expect(despues.correo).toBe(antes.correo);
        expect(despues.imagen_perfil).toBeNull();
      },
    );

    it('también cuenta el correo de una cuenta eliminada', async () => {
      await crearCuenta(dataSource, {
        correo: 'tomado@correo.co',
        eliminado: true,
      });
      const c = await crearCuenta(dataSource);
      const r = await guardar(c, { correo: 'tomado@correo.co' }).expect(409);
      expect(cuerpo(r).errores).toMatchObject([{ campo: 'correo' }]);
    });
  });

  describe('HU-4.4: formato inválido y campos no editables', () => {
    it.each([
      ['nombres', { nombres: 'Camila 3' }],
      ['apellidos', { apellidos: '' }],
      ['lugarNacimiento', { lugarNacimiento: 'B' }],
      ['direccionFacturacion', { direccionFacturacion: 'abc' }],
      ['correo', { correo: 'no-es-correo' }],
      ['genero', { genero: 'MARCIANO' }],
      ['generoOtro', { genero: 'OTRO', generoOtro: '' }],
    ])(
      'un %s inválido responde 400 con un mensaje por campo y no guarda nada',
      async (campo, malo) => {
        const c = await crearCuenta(dataSource);
        const antes = await fila(c.id);
        const r = await guardar(c, malo).expect(400);
        expect(cuerpo(r)).toMatchObject({
          estadoHttp: 400,
          codigo: 'VALIDACION',
        });
        const errores = cuerpo(r).errores ?? [];
        expect(errores.map((e) => e.campo)).toContain(campo);
        expect(errores.every((e) => /[a-záéíóú]/i.test(e.mensaje))).toBe(true);
        expect(await fila(c.id)).toEqual(antes);
      },
    );

    it('informa varios campos inválidos a la vez', async () => {
      const c = await crearCuenta(dataSource);
      const r = await guardar(c, { nombres: '1', correo: 'x' }).expect(400);
      expect(cuerpo(r).errores?.map((e) => e.campo)).toEqual(
        expect.arrayContaining(['nombres', 'correo']),
      );
    });

    it.each([
      ['dni', '999'],
      ['tipoDocumento', 'PASAPORTE'],
      ['fechaNacimiento', '2000-01-01'],
      ['usuario', 'otro.usuario'],
      ['tipo', 'ADMINISTRADOR'],
      ['estado', 'BLOQUEADO'],
      ['contrasena', 'Clave#Otra1'],
    ])(
      'si la petición incluye %s responde 400 y no guarda nada',
      async (campo, valor) => {
        const c = await crearCuenta(dataSource);
        const antes = await fila(c.id);
        const r = await guardar(c, { nombres: 'Otro', [campo]: valor }).expect(
          400,
        );
        expect(cuerpo(r).errores).toEqual(
          expect.arrayContaining([expect.objectContaining({ campo })]),
        );
        expect(await fila(c.id)).toEqual(antes);
      },
    );
  });

  describe('HU-4.5: imagen', () => {
    it('una imagen válida reemplaza la anterior: URL nueva, archivo nuevo y el viejo borrado', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      expect(enDisco(vieja)).toBe(true);

      const r = await guardar(
        c,
        {},
        { contenido: JPG, nombre: 'yo.jpg' },
      ).expect(200);
      const nueva = (r.body as { imagenPerfil: string }).imagenPerfil;
      expect(nueva).toMatch(
        /^http:\/\/localhost:3000\/archivos\/perfiles\/[0-9a-f-]{36}\.jpg$/,
      );
      expect(nueva).not.toBe(vieja);
      expect((await fila(c.id)).imagen_perfil).toBe(nueva);
      expect(enDisco(nueva)).toBe(true);
      expect(enDisco(vieja)).toBe(false);
    });

    it('el nombre del archivo lo genera el servidor, no el cliente', async () => {
      const c = await crearCuenta(dataSource);
      const r = await guardar(
        c,
        {},
        { contenido: PNG, nombre: '../../etc/passwd.png' },
      ).expect(200);
      const url = (r.body as { imagenPerfil: string }).imagenPerfil;
      expect(url).not.toContain('passwd');
      expect(nombreDe(url)).toMatch(/^[0-9a-f-]{36}\.png$/);
    });

    it('quitarImagen deja imagen_perfil en NULL y borra el archivo', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      const r = await guardar(c, { quitarImagen: 'true' }).expect(200);
      expect((r.body as { imagenPerfil: null }).imagenPerfil).toBeNull();
      expect((await fila(c.id)).imagen_perfil).toBeNull();
      expect(enDisco(vieja)).toBe(false);
    });

    it('sin imagen ni quitarImagen, la foto no cambia', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      await guardar(c, { nombres: 'Otro' }).expect(200);
      expect((await fila(c.id)).imagen_perfil).toBe(vieja);
      expect(enDisco(vieja)).toBe(true);
    });

    it('imagen junto con quitarImagen responde 400 y no cambia nada', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      const r = await guardar(
        c,
        { quitarImagen: 'true', nombres: 'Otro' },
        { contenido: PNG, nombre: 'yo.png' },
      ).expect(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
      const f = await fila(c.id);
      expect(f.imagen_perfil).toBe(vieja);
      expect(f.nombres).toBe('Ana');
      expect(enDisco(vieja)).toBe(true);
    });

    it('si el borrado del archivo anterior falla, el cambio se mantiene', async () => {
      const c = await crearCuenta(dataSource);
      await sembrarImagen(c);
      jest
        .spyOn(almacenamiento, 'borrar')
        .mockRejectedValue(new Error('sin permiso'));
      const r = await guardar(
        c,
        {},
        { contenido: PNG, nombre: 'yo.png' },
      ).expect(200);
      const nueva = (r.body as { imagenPerfil: string }).imagenPerfil;
      expect((await fila(c.id)).imagen_perfil).toBe(nueva);
    });
  });

  describe('HU-4.6: imagen inválida y fallo del almacenamiento', () => {
    it('un archivo que no es imagen (aunque se llame .png) responde 400 ARCHIVO_INVALIDO y conserva la anterior', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      const r = await guardar(
        c,
        { nombres: 'Otro' },
        { contenido: Buffer.from('no soy una imagen'), nombre: 'falsa.png' },
      ).expect(400);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 400,
        codigo: 'ARCHIVO_INVALIDO',
        ruta: '/api/usuarios/yo/perfil',
      });
      const f = await fila(c.id);
      expect(f.imagen_perfil).toBe(vieja);
      expect(f.nombres).toBe('Ana');
      expect(enDisco(vieja)).toBe(true);
    });

    it('2 MB + 1 byte responde 413 CARGA_DEMASIADO_GRANDE y no cambia nada', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      const grande = Buffer.concat([
        PNG,
        Buffer.alloc(TAMANO_MAXIMO_BYTES + 1 - PNG.length),
      ]);
      expect(grande.length).toBe(TAMANO_MAXIMO_BYTES + 1);
      const r = await guardar(
        c,
        { nombres: 'Otro' },
        { contenido: grande, nombre: 'grande.png' },
      ).expect(413);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 413,
        codigo: 'CARGA_DEMASIADO_GRANDE',
      });
      const f = await fila(c.id);
      expect(f.imagen_perfil).toBe(vieja);
      expect(f.nombres).toBe('Ana');
    });

    it('exactamente 2 MB se acepta', async () => {
      const c = await crearCuenta(dataSource);
      const justo = Buffer.concat([
        PNG,
        Buffer.alloc(TAMANO_MAXIMO_BYTES - PNG.length),
      ]);
      await guardar(c, {}, { contenido: justo, nombre: 'justo.png' }).expect(
        200,
      );
    });

    it('si falla el almacenamiento responde 503 y no cambia nada en la base', async () => {
      const c = await crearCuenta(dataSource);
      const vieja = await sembrarImagen(c);
      jest
        .spyOn(almacenamiento, 'guardarImagenPerfil')
        .mockRejectedValue(new Error('almacenamiento caído'));
      const r = await guardar(
        c,
        { nombres: 'Otro', correo: 'otro@correo.co' },
        { contenido: PNG, nombre: 'yo.png' },
      ).expect(503);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 503,
        codigo: 'ALMACENAMIENTO_NO_DISPONIBLE',
        mensaje: 'No pudimos guardar la imagen. Inténtalo de nuevo.',
      });
      const f = await fila(c.id);
      expect(f).toMatchObject({
        nombres: 'Ana',
        correo: c.correo,
        imagen_perfil: vieja,
      });
      expect(enDisco(vieja)).toBe(true);
    });
  });

  describe('HU-5: suscripción a noticias', () => {
    const suscrito = async (id: string): Promise<boolean> => {
      const filas: { suscrito_noticias: boolean }[] = await dataSource.query(
        `SELECT suscrito_noticias FROM cliente WHERE id_cliente = $1`,
        [id],
      );
      return filas[0].suscrito_noticias;
    };

    it('HU-5.1: activar la guarda y el perfil la devuelve activada', async () => {
      const c = await crearCuenta(dataSource, { suscrito: false });
      const r = await guardar(c, { suscritoNoticias: 'true' }).expect(200);
      expect((r.body as { suscritoNoticias: boolean }).suscritoNoticias).toBe(
        true,
      );
      expect(await suscrito(c.id)).toBe(true);
      const g = await obtener(c).expect(200);
      expect((g.body as { suscritoNoticias: boolean }).suscritoNoticias).toBe(
        true,
      );
    });

    it('HU-5.2: desactivarla queda en false', async () => {
      const c = await crearCuenta(dataSource, { suscrito: true });
      await guardar(c, { suscritoNoticias: 'false' }).expect(200);
      expect(await suscrito(c.id)).toBe(false);
    });

    it('HU-5.3: sin enviarla, el perfil muestra el valor del registro y guardar no lo cambia', async () => {
      const c = await crearCuenta(dataSource, { suscrito: true });
      const g = await obtener(c).expect(200);
      expect((g.body as { suscritoNoticias: boolean }).suscritoNoticias).toBe(
        true,
      );
      await guardar(c, { nombres: 'Otro' }).expect(200);
      expect(await suscrito(c.id)).toBe(true);
    });

    it('un valor que no es booleano responde 400', async () => {
      const c = await crearCuenta(dataSource, { suscrito: true });
      const r = await guardar(c, { suscritoNoticias: 'quizá' }).expect(400);
      expect(cuerpo(r).errores?.map((e) => e.campo)).toContain(
        'suscritoNoticias',
      );
      expect(await suscrito(c.id)).toBe(true);
    });

    it('un 409 por correo repetido no cambia la suscripción', async () => {
      await crearCuenta(dataSource, { correo: 'tomado@correo.co' });
      const c = await crearCuenta(dataSource, { suscrito: false });
      await guardar(c, {
        correo: 'tomado@correo.co',
        suscritoNoticias: 'true',
      }).expect(409);
      expect(await suscrito(c.id)).toBe(false);
    });

    it('HU-5.4: un administrador que la envía recibe 400 y no cambia nada', async () => {
      const a = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const antes = await fila(a.id);
      const r = await guardar(a, {
        nombres: 'Otro',
        suscritoNoticias: 'true',
      }).expect(400);
      expect(cuerpo(r)).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'suscritoNoticias',
            mensaje: 'Solo los clientes pueden suscribirse a noticias.',
          },
        ],
      });
      expect(await fila(a.id)).toEqual(antes);
    });

    it('HU-5.4: root recibe 403 en la API de perfil', async () => {
      const root = await crearCuenta(dataSource, { tipo: TipoUsuario.ROOT });
      await guardar(root, { suscritoNoticias: 'true' }).expect(403);
    });
  });

  describe('HU-4.8: quién puede usar el perfil', () => {
    it('root recibe 403 PROHIBIDO en GET y en PUT', async () => {
      const root = await crearCuenta(dataSource, { tipo: TipoUsuario.ROOT });
      const g = await obtener(root).expect(403);
      expect(cuerpo(g).codigo).toBe('PROHIBIDO');
      const p = await guardar(root).expect(403);
      expect(cuerpo(p).codigo).toBe('PROHIBIDO');
    });

    it('un administrador PENDIENTE_REGISTRO recibe 403 REGISTRO_PENDIENTE en GET y en PUT', async () => {
      const p = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
      });
      const g = await obtener(p).expect(403);
      expect(cuerpo(g).codigo).toBe('REGISTRO_PENDIENTE');
      const u = await guardar(p).expect(403);
      expect(cuerpo(u).codigo).toBe('REGISTRO_PENDIENTE');
    });

    it.each([
      ['BLOQUEADO', { estado: EstadoUsuario.BLOQUEADO }],
      ['DESACTIVADO', { estado: EstadoUsuario.DESACTIVADO }],
      ['eliminada', { eliminado: true }],
    ])('una cuenta %s recibe 401', async (_n, opciones) => {
      const c = await crearCuenta(dataSource, opciones);
      await obtener(c).expect(401);
    });

    it('ninguna respuesta del perfil incluye contrasena_hash', async () => {
      const c = await crearCuenta(dataSource);
      const g = await obtener(c).expect(200);
      const p = await guardar(c).expect(200);
      for (const r of [g, p]) {
        expect(JSON.stringify(r.body)).not.toMatch(/hash|argon2/i);
      }
    });
  });
});
