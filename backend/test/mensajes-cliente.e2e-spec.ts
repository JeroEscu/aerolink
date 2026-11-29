import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Respuesta {
  id: string;
  contenido: string;
  fechaHora: string;
  respondidoPor: string;
  nueva: boolean;
}
interface MensajeMuro {
  id: string;
  contenido: string;
  fechaHora: string;
  estado: 'PENDIENTE' | 'RESPONDIDO';
  respuesta: Respuesta | null;
  marcado: { por: string; fechaHora: string } | null;
}
interface Muro {
  mensajes: MensajeMuro[];
  pendientes: number;
}
const comoMuro = (r: { body: unknown }) => r.body as Muro;
const comoMensaje = (r: { body: unknown }) => r.body as MensajeMuro;
const comoError = (r: { body: unknown }) => r.body as CuerpoError;

const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000);

describe('Mensajería del cliente (e2e, HU-28)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let cliente: { id: string };
  let token: string;
  let admin: { id: string };

  const enviar = (cuerpo: unknown, t = token) =>
    request(app.getHttpServer())
      .post('/api/mensajes')
      .set('Authorization', `Bearer ${t}`)
      .send(cuerpo as object);

  const abrir = (t = token) =>
    request(app.getHttpServer())
      .post('/api/mensajes/apertura')
      .set('Authorization', `Bearer ${t}`);

  const noVistas = (t = token) =>
    request(app.getHttpServer())
      .get('/api/mensajes/no-vistas')
      .set('Authorization', `Bearer ${t}`);

  /** Inserta un mensaje directamente en la base y devuelve su id. */
  const sembrarMensaje = async (
    idCliente: string,
    contenido: string,
    fecha: Date,
    estado: 'PENDIENTE' | 'RESPONDIDO' = 'PENDIENTE',
  ): Promise<string> => {
    const filas: { id_mensaje: string }[] = await ds.query(
      `INSERT INTO mensaje (id_cliente, contenido, fecha_hora, estado)
       VALUES ($1, $2, $3, $4) RETURNING id_mensaje`,
      [idCliente, contenido, fecha, estado],
    );
    return filas[0].id_mensaje;
  };

  /** Responde un mensaje sembrado: la respuesta queda sin ver. */
  const sembrarRespuesta = async (
    idCliente: string,
    idOriginal: string,
    contenido: string,
    fecha: Date,
  ): Promise<string> => {
    await ds.query(
      `UPDATE mensaje SET estado = 'RESPONDIDO' WHERE id_mensaje = $1`,
      [idOriginal],
    );
    const filas: { id_mensaje: string }[] = await ds.query(
      `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido,
                            fecha_hora, estado)
       VALUES ($1, $2, $3, $4, $5, 'RESPONDIDO') RETURNING id_mensaje`,
      [idCliente, admin.id, idOriginal, contenido, fecha],
    );
    return filas[0].id_mensaje;
  };

  const contar = async (idCliente = cliente.id, estado = 'PENDIENTE') => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM mensaje WHERE id_cliente = $1 AND estado = $2`,
      [idCliente, estado],
    );
    return Number(f[0].n);
  };

  const total = async () => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM mensaje`,
    );
    return Number(f[0].n);
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    cliente = await crearCuenta(ds);
    token = firmarToken(cliente.id);
    admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
  });

  describe('5.1: enviar', () => {
    it('201: queda PENDIENTE, sin respuesta, y aparece al final del muro', async () => {
      await sembrarMensaje(cliente.id, 'Anterior', hace(5));
      const r = await enviar({
        contenido: '  Hola, necesito ayuda\ncon mi reserva  ',
      });
      expect(r.status).toBe(201);
      const m = comoMensaje(r);
      expect(m).toMatchObject({
        contenido: 'Hola, necesito ayuda\ncon mi reserva',
        estado: 'PENDIENTE',
        respuesta: null,
      });
      expect(new Date(m.fechaHora).getTime()).toBeGreaterThan(
        Date.now() - 60_000,
      );
      const muro = comoMuro(await abrir());
      expect(muro.mensajes.map((x) => x.contenido)).toEqual([
        'Anterior',
        'Hola, necesito ayuda\ncon mi reserva',
      ]);
      expect(muro.pendientes).toBe(2);
    });

    it('acepta exactamente 1000 caracteres y 1000 emojis', async () => {
      expect((await enviar({ contenido: 'a'.repeat(1000) })).status).toBe(201);
      expect((await enviar({ contenido: '😀'.repeat(1000) })).status).toBe(201);
      expect(await contar()).toBe(2);
    });

    it('guarda el texto tal cual, sin interpretarlo como HTML', async () => {
      const texto = '<b>hola</b> <script>alert(1)</script>';
      const r = await enviar({ contenido: texto });
      expect(r.status).toBe(201);
      expect(comoMensaje(r).contenido).toBe(texto);
    });
  });

  describe('5.2: texto inválido', () => {
    it.each([
      ['vacío', { contenido: '' }, 'Escribe un mensaje antes de enviar.'],
      [
        'solo espacios',
        { contenido: '  \n  ' },
        'Escribe un mensaje antes de enviar.',
      ],
      ['sin el campo', {}, 'Escribe un mensaje antes de enviar.'],
      [
        'de 1001 caracteres',
        { contenido: 'a'.repeat(1001) },
        'El mensaje no puede pasar de 1000 caracteres.',
      ],
      [
        'de 1001 emojis',
        { contenido: '😀'.repeat(1001) },
        'El mensaje no puede pasar de 1000 caracteres.',
      ],
    ])(
      '400 VALIDACION con un mensaje %s y no guarda nada',
      async (_n, cuerpo, texto) => {
        const r = await enviar(cuerpo);
        expect(r.status).toBe(400);
        const e = comoError(r);
        expect(e.codigo).toBe('VALIDACION');
        expect(e.errores).toEqual([{ campo: 'contenido', mensaje: texto }]);
        expect(await total()).toBe(0);
      },
    );

    it('rechaza un campo no declarado', async () => {
      const r = await enviar({ contenido: 'Hola', estado: 'RESPONDIDO' });
      expect(r.status).toBe(400);
      expect(await total()).toBe(0);
    });
  });

  describe('5.3: tope de pendientes', () => {
    it('con 3 pendientes responde 409 y no guarda el cuarto', async () => {
      for (const n of [1, 2, 3]) {
        expect((await enviar({ contenido: `Mensaje ${n}` })).status).toBe(201);
      }
      const r = await enviar({ contenido: 'Cuarto' });
      expect(r.status).toBe(409);
      expect(comoError(r)).toMatchObject({
        codigo: 'LIMITE_MENSAJES_PENDIENTES',
        mensaje: 'Espera la respuesta de un administrador',
      });
      expect(await contar()).toBe(3);
    });

    it('los mensajes respondidos no cuentan para el tope', async () => {
      const original = await sembrarMensaje(cliente.id, 'Viejo', hace(10));
      await sembrarRespuesta(cliente.id, original, 'Listo', hace(9));
      await sembrarMensaje(cliente.id, 'P1', hace(3));
      await sembrarMensaje(cliente.id, 'P2', hace(2));
      expect((await enviar({ contenido: 'P3' })).status).toBe(201);
      expect((await enviar({ contenido: 'P4' })).status).toBe(409);
    });

    it('los pendientes de otro cliente no cuentan', async () => {
      const otro = await crearCuenta(ds);
      for (const n of [1, 2, 3]) {
        await sembrarMensaje(otro.id, `Otro ${n}`, hace(n));
      }
      expect((await enviar({ contenido: 'Mío' })).status).toBe(201);
    });
  });

  describe('5.4: muro propio', () => {
    it('devuelve del más antiguo al más reciente, con su estado y su respuesta', async () => {
      const m1 = await sembrarMensaje(cliente.id, 'Primero', hace(48));
      await sembrarRespuesta(cliente.id, m1, 'Respuesta uno', hace(40));
      await sembrarMensaje(cliente.id, 'Segundo', hace(3));
      const muro = comoMuro(await abrir());
      expect(muro.mensajes).toHaveLength(2);
      expect(muro.mensajes[0]).toMatchObject({
        id: m1,
        contenido: 'Primero',
        estado: 'RESPONDIDO',
        respuesta: {
          contenido: 'Respuesta uno',
          respondidoPor: 'Ana Pérez',
        },
      });
      expect(muro.mensajes[1]).toMatchObject({
        contenido: 'Segundo',
        estado: 'PENDIENTE',
        respuesta: null,
      });
      expect(muro.pendientes).toBe(1);
    });

    it('un cliente no ve los mensajes de otro, ni la respuesta ni la marca de visto', async () => {
      const otro = await crearCuenta(ds);
      const delOtro = await sembrarMensaje(
        otro.id,
        'Secreto del otro',
        hace(5),
      );
      await sembrarRespuesta(otro.id, delOtro, 'Respuesta al otro', hace(4));
      await sembrarMensaje(cliente.id, 'Mío', hace(2));

      const mio = comoMuro(await abrir());
      expect(mio.mensajes.map((m) => m.contenido)).toEqual(['Mío']);
      const delOtroMuro = comoMuro(await abrir(firmarToken(otro.id)));
      expect(delOtroMuro.mensajes.map((m) => m.contenido)).toEqual([
        'Secreto del otro',
      ]);
      expect(delOtroMuro.mensajes[0].respuesta?.nueva).toBe(true);
    });

    it('el muro vacío devuelve listas vacías', async () => {
      expect(comoMuro(await abrir())).toEqual({ mensajes: [], pendientes: 0 });
    });

    it('conserva el nombre del administrador eliminado (borrado lógico, MS5)', async () => {
      const original = await sembrarMensaje(cliente.id, 'Hola', hace(5));
      await sembrarRespuesta(
        cliente.id,
        original,
        'Hola, ¿en qué ayudo?',
        hace(4),
      );
      await ds.query(
        `UPDATE usuario SET eliminado = true WHERE id_usuario = $1`,
        [admin.id],
      );
      const muro = comoMuro(await abrir());
      expect(muro.mensajes[0].respuesta?.respondidoPor).toBe('Ana Pérez');
    });
  });

  describe('5.5: contador y vistas', () => {
    it('cuenta las respuestas sin ver; abrir las marca «nueva» y baja el contador a 0, también tras recargar', async () => {
      const m1 = await sembrarMensaje(cliente.id, 'Uno', hace(30));
      const m2 = await sembrarMensaje(cliente.id, 'Dos', hace(29));
      const m3 = await sembrarMensaje(cliente.id, 'Tres', hace(28));
      await sembrarRespuesta(cliente.id, m1, 'R1', hace(20));
      await sembrarRespuesta(cliente.id, m2, 'R2', hace(19));
      await sembrarRespuesta(cliente.id, m3, 'R3', hace(18));
      // Una de las tres ya estaba vista.
      await ds.query(
        `UPDATE mensaje SET fecha_vista = now() WHERE contenido = 'R3'`,
      );
      expect((await noVistas()).body).toEqual({ cantidad: 2 });

      const muro = comoMuro(await abrir());
      expect(muro.mensajes.map((m) => m.respuesta?.nueva)).toEqual([
        true,
        true,
        false,
      ]);
      expect((await noVistas()).body).toEqual({ cantidad: 0 });
      const sinVer: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM mensaje
         WHERE id_cliente = $1 AND id_mensaje_original IS NOT NULL AND fecha_vista IS NULL`,
        [cliente.id],
      );
      expect(sinVer[0].n).toBe('0');

      // Al recargar, ya no son nuevas.
      const otraVez = comoMuro(await abrir());
      expect(otraVez.mensajes.every((m) => m.respuesta?.nueva === false)).toBe(
        true,
      );
    });

    it('abrir no marca las respuestas de otro cliente', async () => {
      const otro = await crearCuenta(ds);
      const m = await sembrarMensaje(otro.id, 'Del otro', hace(5));
      await sembrarRespuesta(otro.id, m, 'R', hace(4));
      await abrir();
      expect((await noVistas(firmarToken(otro.id))).body).toEqual({
        cantidad: 1,
      });
    });

    it('un cliente sin respuestas ve 0', async () => {
      await sembrarMensaje(cliente.id, 'Pendiente', hace(1));
      expect((await noVistas()).body).toEqual({ cantidad: 0 });
    });
  });

  describe('5.6: actualizar', () => {
    it('una respuesta registrada después aparece en la siguiente apertura como nueva', async () => {
      const m = await sembrarMensaje(cliente.id, 'Pregunta', hace(5));
      const primera = comoMuro(await abrir());
      expect(primera.mensajes[0].respuesta).toBeNull();
      await sembrarRespuesta(cliente.id, m, 'Respuesta tardía', hace(0));
      const segunda = comoMuro(await abrir());
      expect(segunda.mensajes[0]).toMatchObject({
        estado: 'RESPONDIDO',
        respuesta: { contenido: 'Respuesta tardía', nueva: true },
      });
    });
  });

  describe('10.2.5: mensaje marcado como respondido (MS7)', () => {
    /** Marca un mensaje sembrado: respuesta sin texto y sin ver, como la guarda el administrador. */
    const sembrarMarca = async (idOriginal: string, fecha: Date) => {
      await ds.query(
        `UPDATE mensaje SET estado = 'RESPONDIDO' WHERE id_mensaje = $1`,
        [idOriginal],
      );
      await ds.query(
        `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido,
                              fecha_hora, estado)
         VALUES ($1, $2, $3, NULL, $4, 'RESPONDIDO')`,
        [cliente.id, admin.id, idOriginal, fecha],
      );
    };

    it('el muro lo muestra RESPONDIDO con `marcado` y sin respuesta, y nunca como nueva', async () => {
      const m1 = await sembrarMensaje(cliente.id, 'Pregunta', hace(10));
      await sembrarMarca(m1, hace(9));
      for (let i = 0; i < 2; i++) {
        const muro = comoMuro(await abrir());
        expect(muro.mensajes).toHaveLength(1);
        expect(muro.mensajes[0]).toMatchObject({
          id: m1,
          estado: 'RESPONDIDO',
          respuesta: null,
          marcado: { por: 'Ana Pérez' },
        });
        expect(
          Date.parse(muro.mensajes[0].marcado?.fechaHora ?? ''),
        ).not.toBeNaN();
        expect(muro.pendientes).toBe(0);
      }
    });

    it('no cuenta como respuesta sin ver y abrir no la marca como vista', async () => {
      const m1 = await sembrarMensaje(cliente.id, 'Uno', hace(10));
      const m2 = await sembrarMensaje(cliente.id, 'Dos', hace(9));
      await sembrarMarca(m1, hace(8));
      expect((await noVistas()).body).toEqual({ cantidad: 0 });
      await sembrarRespuesta(cliente.id, m2, 'Con texto', hace(7));
      expect((await noVistas()).body).toEqual({ cantidad: 1 });

      const muro = comoMuro(await abrir());
      expect(muro.mensajes[0].marcado).not.toBeNull();
      expect(muro.mensajes[1].respuesta).toMatchObject({
        contenido: 'Con texto',
        nueva: true,
      });
      expect((await noVistas()).body).toEqual({ cantidad: 0 });
      const marca: { fecha_vista: Date | null }[] = await ds.query(
        `SELECT fecha_vista FROM mensaje WHERE contenido IS NULL`,
      );
      expect(marca).toEqual([{ fecha_vista: null }]);
    });

    it('con 3 pendientes, si se marca 1, vuelve a poder enviar (201) y el siguiente da 409', async () => {
      const ids = [
        await sembrarMensaje(cliente.id, 'P1', hace(4)),
        await sembrarMensaje(cliente.id, 'P2', hace(3)),
        await sembrarMensaje(cliente.id, 'P3', hace(2)),
      ];
      expect((await enviar({ contenido: 'Cuarto' })).status).toBe(409);
      await sembrarMarca(ids[0], hace(1));
      const r = await enviar({ contenido: 'Cuarto' });
      expect(r.status).toBe(201);
      expect(comoMensaje(r).marcado).toBeNull();
      expect((await enviar({ contenido: 'Quinto' })).status).toBe(409);
    });
  });

  describe('5.7: permisos', () => {
    const rutas = [
      ['post', '/api/mensajes/apertura'],
      ['post', '/api/mensajes'],
      ['get', '/api/mensajes/no-vistas'],
    ] as const;

    it('sin sesión: 401 en las tres rutas', async () => {
      for (const [metodo, ruta] of rutas) {
        const r = await request(app.getHttpServer())[metodo](ruta).send({
          contenido: 'Hola',
        });
        expect({ ruta, estado: r.status }).toEqual({ ruta, estado: 401 });
      }
    });

    it('administrador y root: 403 PROHIBIDO en las tres rutas y no guardan nada', async () => {
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      for (const t of [firmarToken(admin.id), firmarToken(root.id)]) {
        for (const [metodo, ruta] of rutas) {
          const r = await request(app.getHttpServer())
            [metodo](ruta)
            .set('Authorization', `Bearer ${t}`)
            .send({ contenido: 'Hola' });
          expect({ ruta, estado: r.status }).toEqual({ ruta, estado: 403 });
          expect(comoError(r).codigo).toBe('PROHIBIDO');
        }
      }
      expect(await total()).toBe(0);
    });

    it('un cliente con la cuenta bloqueada no entra (SEG-4)', async () => {
      await ds.query(`UPDATE usuario SET estado = $2 WHERE id_usuario = $1`, [
        cliente.id,
        EstadoUsuario.BLOQUEADO,
      ]);
      expect((await enviar({ contenido: 'Hola' })).status).toBe(401);
      expect(await total()).toBe(0);
    });
  });
});
