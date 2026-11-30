import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import {
  crearAdministradorPendiente,
  crearCuenta,
} from './utilidades/fabricas';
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
interface Fila {
  id: string;
  cliente: { nombre: string; usuario: string };
  fechaHora: string;
  extracto: string;
  estado: string;
  respondidoPor: string | null;
  sinRespuesta: boolean;
}
interface Pagina {
  elementos: Fila[];
  total: number;
  pagina: number;
  tamano: number;
}
interface Abierto {
  mensaje: MensajeMuro;
  cliente: { nombre: string; usuario: string };
  muro: MensajeMuro[];
}
const cuerpo = <T>(r: { body: unknown }) => r.body as T;
const comoError = (r: { body: unknown }) => r.body as CuerpoError;

const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000);
const ID_INEXISTENTE = '11111111-1111-4111-8111-111111111111';

describe('Mensajería del administrador (e2e, HU-29)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let admin: { id: string };
  let tokenAdmin: string;

  const get = (ruta: string, t = tokenAdmin) =>
    request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${t}`);

  const responder = (id: string, contenido: unknown, t = tokenAdmin) =>
    request(app.getHttpServer())
      .post(`/api/admin/mensajes/${id}/respuesta`)
      .set('Authorization', `Bearer ${t}`)
      .send(contenido === undefined ? {} : { contenido });

  const marcar = (id: string, t = tokenAdmin) =>
    request(app.getHttpServer())
      .post(`/api/admin/mensajes/${id}/marca`)
      .set('Authorization', `Bearer ${t}`);

  const sembrarMensaje = async (
    idCliente: string,
    contenido: string,
    fecha: Date,
  ): Promise<string> => {
    const filas: { id_mensaje: string }[] = await ds.query(
      `INSERT INTO mensaje (id_cliente, contenido, fecha_hora, estado)
       VALUES ($1, $2, $3, 'PENDIENTE') RETURNING id_mensaje`,
      [idCliente, contenido, fecha],
    );
    return filas[0].id_mensaje;
  };

  /** Marca el original como RESPONDIDO e inserta su respuesta (sin ver). */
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

  const nombrar = (id: string, nombres: string, apellidos: string) =>
    ds.query(
      `UPDATE usuario SET nombres = $2, apellidos = $3 WHERE id_usuario = $1`,
      [id, nombres, apellidos],
    );

  const contarFilas = async (estado?: string) => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM mensaje WHERE $1::text IS NULL OR estado = $1`,
      [estado ?? null],
    );
    return Number(f[0].n);
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    await nombrar(admin.id, 'Luis', 'Mora');
    tokenAdmin = firmarToken(admin.id);
  });

  describe('6.1: bandeja de pendientes y contador', () => {
    it('12 pendientes: la página 1 trae los 10 más antiguos primero y la 2 los otros 2', async () => {
      const cliente = await crearCuenta(ds);
      await nombrar(cliente.id, 'Camila', 'Rojas');
      for (let i = 0; i < 12; i++) {
        // El de i = 0 es el más reciente; el de i = 11, el más antiguo.
        await sembrarMensaje(cliente.id, `Mensaje ${i}`, hace(i + 1));
      }
      const p1 = cuerpo<Pagina>(await get('/api/admin/mensajes'));
      expect(p1).toMatchObject({ total: 12, pagina: 1, tamano: 10 });
      expect(p1.elementos).toHaveLength(10);
      expect(p1.elementos[0]).toMatchObject({
        cliente: { nombre: 'Camila Rojas', usuario: cliente.usuario },
        extracto: 'Mensaje 11',
        estado: 'PENDIENTE',
        respondidoPor: null,
      });
      const fechas = p1.elementos.map((e) => Date.parse(e.fechaHora));
      expect([...fechas].sort((a, b) => a - b)).toEqual(fechas);

      const p2 = cuerpo<Pagina>(await get('/api/admin/mensajes?pagina=2'));
      expect(p2.elementos.map((e) => e.extracto)).toEqual([
        'Mensaje 1',
        'Mensaje 0',
      ]);
    });

    it('el contador cuenta los pendientes de todos los clientes, también los bloqueados', async () => {
      const a = await crearCuenta(ds);
      const b = await crearCuenta(ds, { estado: EstadoUsuario.BLOQUEADO });
      await sembrarMensaje(a.id, 'Uno', hace(3));
      await sembrarMensaje(b.id, 'Dos', hace(2));
      const r = await get('/api/admin/mensajes/pendientes');
      expect(r.status).toBe(200);
      expect(cuerpo<{ cantidad: number }>(r)).toEqual({ cantidad: 2 });
    });

    it('el extracto se limita a 120 caracteres y no trae saltos de línea', async () => {
      const cliente = await crearCuenta(ds);
      await sembrarMensaje(cliente.id, `Hola\n\n${'x'.repeat(500)}`, hace(1));
      const p = cuerpo<Pagina>(await get('/api/admin/mensajes'));
      expect(p.elementos[0].extracto).toHaveLength(120);
      expect(p.elementos[0].extracto.startsWith('Hola x')).toBe(true);
    });

    it('una página fuera de rango trae elementos vacíos y el total', async () => {
      const cliente = await crearCuenta(ds);
      await sembrarMensaje(cliente.id, 'Uno', hace(1));
      const p = cuerpo<Pagina>(await get('/api/admin/mensajes?pagina=5'));
      expect(p).toMatchObject({ elementos: [], total: 1, pagina: 5 });
    });
  });

  describe('6.2: respondidos', () => {
    it('solo trae los respondidos, del atendido más recientemente al más antiguo, con quién respondió', async () => {
      const cliente = await crearCuenta(ds);
      const nuevo = await sembrarMensaje(cliente.id, 'Segundo', hace(10));
      const viejo = await sembrarMensaje(cliente.id, 'Primero', hace(20));
      await sembrarMensaje(cliente.id, 'Sigue pendiente', hace(5));
      await sembrarRespuesta(cliente.id, nuevo, 'Respuesta 2', hace(9));
      await sembrarRespuesta(cliente.id, viejo, 'Respuesta 1', hace(19));

      const p = cuerpo<Pagina>(
        await get('/api/admin/mensajes?estado=RESPONDIDO'),
      );
      expect(p.total).toBe(2);
      expect(p.elementos.map((e) => e.extracto)).toEqual([
        'Segundo',
        'Primero',
      ]);
      expect(p.elementos.every((e) => e.estado === 'RESPONDIDO')).toBe(true);
      expect(p.elementos[0].respondidoPor).toBe('Luis Mora');
      // La respuesta no aparece como fila de la bandeja.
      expect(p.elementos.map((e) => e.extracto)).not.toContain('Respuesta 1');
    });
  });

  describe('orden de respondidos por fecha de atención', () => {
    it('A, B y C enviados en orden; se responde C, se marca A y se responde B: B, A, C', async () => {
      const cliente = await crearCuenta(ds);
      const a = await sembrarMensaje(cliente.id, 'Mensaje A', hace(30));
      const b = await sembrarMensaje(cliente.id, 'Mensaje B', hace(20));
      const c = await sembrarMensaje(cliente.id, 'Mensaje C', hace(10));
      expect((await responder(c, 'Respuesta C')).status).toBe(201);
      expect((await marcar(a)).status).toBe(201);
      expect((await responder(b, 'Respuesta B')).status).toBe(201);

      const p = cuerpo<Pagina>(
        await get('/api/admin/mensajes?estado=RESPONDIDO'),
      );
      expect(p.elementos.map((e) => e.extracto)).toEqual([
        'Mensaje B',
        'Mensaje A',
        'Mensaje C',
      ]);
    });

    it('los pendientes siguen por fecha del mensaje', async () => {
      const cliente = await crearCuenta(ds);
      await sembrarMensaje(cliente.id, 'Mensaje B', hace(20));
      await sembrarMensaje(cliente.id, 'Mensaje A', hace(30));
      await sembrarMensaje(cliente.id, 'Mensaje C', hace(10));
      const p = cuerpo<Pagina>(await get('/api/admin/mensajes'));
      expect(p.elementos.map((e) => e.extracto)).toEqual([
        'Mensaje A',
        'Mensaje B',
        'Mensaje C',
      ]);
    });

    it('con 11 respondidos, las páginas 1 y 2 no repiten ni pierden mensajes', async () => {
      const cliente = await crearCuenta(ds);
      for (let i = 0; i < 11; i++) {
        const id = await sembrarMensaje(
          cliente.id,
          `Mensaje ${i}`,
          hace(100 - i),
        );
        await sembrarRespuesta(cliente.id, id, `Respuesta ${i}`, hace(50 - i));
      }
      const p1 = cuerpo<Pagina>(
        await get('/api/admin/mensajes?estado=RESPONDIDO'),
      );
      const p2 = cuerpo<Pagina>(
        await get('/api/admin/mensajes?estado=RESPONDIDO&pagina=2'),
      );
      expect(p1.elementos).toHaveLength(10);
      expect(p2.elementos).toHaveLength(1);
      const extractos = [...p1.elementos, ...p2.elementos].map(
        (e) => e.extracto,
      );
      expect(new Set(extractos).size).toBe(11);
      // La respuesta de i = 0 es la más antigua (hace 50 h): queda al final.
      expect(extractos[0]).toBe('Mensaje 10');
      expect(extractos[10]).toBe('Mensaje 0');
    });
  });

  describe('6.3: mensaje abierto', () => {
    it('trae el mensaje, el cliente y su muro, sin cambiar nada', async () => {
      const cliente = await crearCuenta(ds);
      const otro = await crearCuenta(ds);
      await nombrar(cliente.id, 'Camila', 'Rojas');
      const respondido = await sembrarMensaje(cliente.id, 'Viejo', hace(30));
      await sembrarRespuesta(
        cliente.id,
        respondido,
        'Ya te respondí',
        hace(29),
      );
      const pendiente = await sembrarMensaje(cliente.id, 'Nuevo', hace(2));
      await sembrarMensaje(otro.id, 'Ajeno', hace(1));
      const antes = await contarFilas();

      const r = await get(`/api/admin/mensajes/${pendiente}`);
      expect(r.status).toBe(200);
      const abierto = cuerpo<Abierto>(r);
      expect(abierto.mensaje).toMatchObject({
        id: pendiente,
        estado: 'PENDIENTE',
        respuesta: null,
      });
      expect(abierto.cliente).toEqual({
        nombre: 'Camila Rojas',
        usuario: cliente.usuario,
      });
      expect(abierto.muro.map((m) => m.contenido)).toEqual(['Viejo', 'Nuevo']);
      expect(abierto.muro[0].respuesta).toMatchObject({
        contenido: 'Ya te respondí',
        respondidoPor: 'Luis Mora',
        nueva: false,
      });
      // No marca vistas, no reserva ni cambia estados.
      const vistas: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM mensaje WHERE fecha_vista IS NOT NULL`,
      );
      expect(vistas[0].n).toBe('0');
      expect(await contarFilas()).toBe(antes);
      expect(await contarFilas('PENDIENTE')).toBe(2);
    });

    it('un mensaje ya respondido se abre con su respuesta', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(5));
      await sembrarRespuesta(cliente.id, id, 'Claro', hace(4));
      const abierto = cuerpo<Abierto>(await get(`/api/admin/mensajes/${id}`));
      expect(abierto.mensaje.estado).toBe('RESPONDIDO');
      expect(abierto.mensaje.respuesta?.contenido).toBe('Claro');
    });
  });

  describe('6.4: responder', () => {
    it('201: guarda la respuesta sin ver, pasa el original a RESPONDIDO y baja el contador', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Necesito ayuda', hace(2));

      const r = await responder(id, '  Con gusto te ayudo  ');
      expect(r.status).toBe(201);
      const m = cuerpo<MensajeMuro>(r);
      expect(m).toMatchObject({ id, estado: 'RESPONDIDO' });
      expect(m.respuesta).toMatchObject({
        contenido: 'Con gusto te ayudo',
        respondidoPor: 'Luis Mora',
      });

      const filas: {
        id_cliente: string;
        id_administrador: string;
        id_mensaje_original: string;
        estado: string;
        fecha_vista: Date | null;
      }[] = await ds.query(
        `SELECT id_cliente, id_administrador, id_mensaje_original, estado, fecha_vista
         FROM mensaje WHERE id_mensaje_original = $1`,
        [id],
      );
      expect(filas).toEqual([
        {
          id_cliente: cliente.id,
          id_administrador: admin.id,
          id_mensaje_original: id,
          estado: 'RESPONDIDO',
          fecha_vista: null,
        },
      ]);
      expect(
        cuerpo<{ cantidad: number }>(
          await get('/api/admin/mensajes/pendientes'),
        ).cantidad,
      ).toBe(0);
      // El cliente la ve como respuesta sin ver.
      const noVistas = await request(app.getHttpServer())
        .get('/api/mensajes/no-vistas')
        .set('Authorization', `Bearer ${firmarToken(cliente.id)}`);
      expect(cuerpo<{ cantidad: number }>(noVistas).cantidad).toBe(1);
    });
  });

  describe('6.5: correo', () => {
    it('envía el aviso con enlace a /mensajes, sin el texto de la respuesta, aunque no esté suscrito', async () => {
      const cliente = await crearCuenta(ds, { suscrito: false });
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(1));
      const r = await responder(id, 'Texto secreto de la respuesta');
      expect(r.status).toBe(201);
      await correo.esperarPendientes();

      const enviados = correo.correosEnMemoria();
      expect(enviados).toHaveLength(1);
      expect(enviados[0].para).toBe(cliente.correo);
      expect(enviados[0].asunto).toBe(
        'Tienes una respuesta de un administrador',
      );
      expect(enviados[0].html).toContain('/mensajes"');
      expect(enviados[0].html).not.toContain('Texto secreto');
    });

    it('sale igual con el cliente BLOQUEADO, y su pendiente seguía en la bandeja', async () => {
      const cliente = await crearCuenta(ds, {
        estado: EstadoUsuario.BLOQUEADO,
      });
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(1));
      const bandeja = cuerpo<Pagina>(await get('/api/admin/mensajes'));
      expect(bandeja.elementos.map((e) => e.id)).toEqual([id]);

      expect((await responder(id, 'Respuesta')).status).toBe(201);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(1);
      expect(correo.correosEnMemoria()[0].para).toBe(cliente.correo);
    });
  });

  describe('6.7: respuesta inválida', () => {
    let idPendiente: string;
    let idCliente: string;

    beforeEach(async () => {
      const cliente = await crearCuenta(ds);
      idCliente = cliente.id;
      idPendiente = await sembrarMensaje(cliente.id, 'Hola', hace(2));
    });

    it.each([
      ['vacía', '', 'Escribe un mensaje antes de enviar.'],
      ['solo espacios', '   \n ', 'Escribe un mensaje antes de enviar.'],
      [
        'de 1001 caracteres',
        'a'.repeat(1001),
        'El mensaje no puede pasar de 1000 caracteres.',
      ],
    ])(
      '400 VALIDACION con una respuesta %s y no guarda nada',
      async (_c, texto, mensaje) => {
        const r = await responder(idPendiente, texto);
        expect(r.status).toBe(400);
        expect(comoError(r).codigo).toBe('VALIDACION');
        expect(comoError(r).errores?.map((e) => e.mensaje)).toContain(mensaje);
        expect(await contarFilas()).toBe(1);
        expect(await contarFilas('PENDIENTE')).toBe(1);
      },
    );

    it('400 sin cuerpo y con campos no declarados', async () => {
      expect((await responder(idPendiente, undefined)).status).toBe(400);
      const r = await request(app.getHttpServer())
        .post(`/api/admin/mensajes/${idPendiente}/respuesta`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ contenido: 'Hola', extra: 1 });
      expect(r.status).toBe(400);
      expect(await contarFilas()).toBe(1);
    });

    it('acepta exactamente 1000 caracteres', async () => {
      expect((await responder(idPendiente, 'a'.repeat(1000))).status).toBe(201);
    });

    it('404 con un id inexistente, un id inválido o el id de una respuesta', async () => {
      const idRespuesta = await sembrarRespuesta(
        idCliente,
        idPendiente,
        'Ya',
        hace(1),
      );
      for (const id of [ID_INEXISTENTE, 'no-es-uuid', idRespuesta]) {
        const r = await responder(id, 'Hola');
        expect({ id, estado: r.status }).toEqual({ id, estado: 404 });
        expect(comoError(r)).toMatchObject({
          codigo: 'NO_ENCONTRADO',
          mensaje: 'El mensaje no existe',
        });
        const a = await get(`/api/admin/mensajes/${id}`);
        expect({ id, estado: a.status }).toEqual({ id, estado: 404 });
      }
      expect(await contarFilas()).toBe(2);
    });

    it('409 si ya fue respondido, con el nombre de quien respondió, y no guarda otra', async () => {
      const otroAdmin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      await nombrar(otroAdmin.id, 'Marta', 'Gil');
      expect((await responder(idPendiente, 'Primera')).status).toBe(201);

      const r = await responder(
        idPendiente,
        'Segunda',
        firmarToken(otroAdmin.id),
      );
      expect(r.status).toBe(409);
      expect(comoError(r)).toMatchObject({
        codigo: 'MENSAJE_YA_RESPONDIDO',
        mensaje: 'Este mensaje ya fue respondido por Luis Mora',
      });
      expect(await contarFilas()).toBe(2);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(1);
    });

    it('el nombre del primero se conserva aunque ese administrador sea eliminado', async () => {
      await sembrarRespuesta(idCliente, idPendiente, 'Ya', hace(1));
      await ds.query(
        `UPDATE usuario SET eliminado = true, estado = 'DESACTIVADO' WHERE id_usuario = $1`,
        [admin.id],
      );
      const otro = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const r = await responder(idPendiente, 'Tarde', firmarToken(otro.id));
      expect(r.status).toBe(409);
      expect(comoError(r).mensaje).toBe(
        'Este mensaje ya fue respondido por Luis Mora',
      );
    });

    it('400 con un parámetro de bandeja inválido', async () => {
      for (const consulta of ['estado=OTRO', 'pagina=0', 'pagina=x']) {
        const r = await get(`/api/admin/mensajes?${consulta}`);
        expect({ consulta, estado: r.status }).toEqual({
          consulta,
          estado: 400,
        });
        expect(comoError(r).codigo).toBe('VALIDACION');
      }
    });
  });

  describe('6.8: bandeja vacía y permisos', () => {
    it('sin pendientes la bandeja viene vacía y el contador en 0', async () => {
      const p = cuerpo<Pagina>(await get('/api/admin/mensajes'));
      expect(p).toMatchObject({ elementos: [], total: 0, pagina: 1 });
      expect(
        cuerpo<{ cantidad: number }>(
          await get('/api/admin/mensajes/pendientes'),
        ).cantidad,
      ).toBe(0);
    });

    const rutas = [
      ['get', '/api/admin/mensajes'],
      ['get', '/api/admin/mensajes/pendientes'],
      ['get', `/api/admin/mensajes/${ID_INEXISTENTE}`],
      ['post', `/api/admin/mensajes/${ID_INEXISTENTE}/respuesta`],
      ['post', `/api/admin/mensajes/${ID_INEXISTENTE}/marca`],
    ] as const;

    it('sin sesión: 401 en todas las rutas', async () => {
      for (const [metodo, ruta] of rutas) {
        const r = await request(app.getHttpServer())
          [metodo](ruta)
          .send({ contenido: 'Hola' });
        expect({ ruta, estado: r.status }).toEqual({ ruta, estado: 401 });
      }
    });

    it('cliente y root: 403 PROHIBIDO; administrador pendiente: 403 REGISTRO_PENDIENTE; no guardan nada', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(1));
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const pendiente = await crearAdministradorPendiente(ds);
      const casos = [
        [firmarToken(cliente.id), 'PROHIBIDO'],
        [firmarToken(root.id), 'PROHIBIDO'],
        [firmarToken(pendiente.id), 'REGISTRO_PENDIENTE'],
      ];
      for (const [t, codigo] of casos) {
        for (const [metodo, ruta] of rutas) {
          const r = await request(app.getHttpServer())
            [metodo](ruta)
            .set('Authorization', `Bearer ${t}`)
            .send({ contenido: 'Hola' });
          expect({ ruta, estado: r.status }).toEqual({ ruta, estado: 403 });
          expect(comoError(r).codigo).toBe(codigo);
        }
        const r = await request(app.getHttpServer())
          .post(`/api/admin/mensajes/${id}/respuesta`)
          .set('Authorization', `Bearer ${t}`)
          .send({ contenido: 'Hola' });
        expect(r.status).toBe(403);
      }
      expect(await contarFilas()).toBe(1);
      expect(await contarFilas('PENDIENTE')).toBe(1);
    });
  });

  describe('10.2.4, 10.2.5 y 10.2.7: marcar como respondido', () => {
    it('201: guarda la huella sin texto, baja el contador, va a Respondidos con sinRespuesta y no envía correo', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Necesito ayuda', hace(2));
      const otro = await sembrarMensaje(cliente.id, 'Otro', hace(1));

      const r = await marcar(id);
      expect(r.status).toBe(201);
      const m = cuerpo<MensajeMuro>(r);
      expect(m).toMatchObject({ id, estado: 'RESPONDIDO', respuesta: null });
      expect(m.marcado?.por).toBe('Luis Mora');
      expect(Number.isNaN(Date.parse(m.marcado?.fechaHora ?? ''))).toBe(false);

      const filas: {
        id_cliente: string;
        id_administrador: string;
        contenido: string | null;
        estado: string;
        fecha_vista: Date | null;
        fecha_hora: Date;
      }[] = await ds.query(
        `SELECT id_cliente, id_administrador, contenido, estado, fecha_vista, fecha_hora
         FROM mensaje WHERE id_mensaje_original = $1`,
        [id],
      );
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({
        id_cliente: cliente.id,
        id_administrador: admin.id,
        contenido: null,
        estado: 'RESPONDIDO',
        fecha_vista: null,
      });
      expect(filas[0].fecha_hora).toBeInstanceOf(Date);

      expect(
        cuerpo<{ cantidad: number }>(
          await get('/api/admin/mensajes/pendientes'),
        ).cantidad,
      ).toBe(1);
      const pendientes = cuerpo<Pagina>(await get('/api/admin/mensajes'));
      expect(pendientes.elementos.map((e) => e.id)).toEqual([otro]);
      expect(pendientes.elementos[0].sinRespuesta).toBe(false);
      const respondidos = cuerpo<Pagina>(
        await get('/api/admin/mensajes?estado=RESPONDIDO'),
      );
      expect(respondidos.elementos).toHaveLength(1);
      expect(respondidos.elementos[0]).toMatchObject({
        id,
        respondidoPor: 'Luis Mora',
        sinRespuesta: true,
      });

      const abierto = cuerpo<Abierto>(await get(`/api/admin/mensajes/${id}`));
      expect(abierto.mensaje.respuesta).toBeNull();
      expect(abierto.mensaje.marcado?.por).toBe('Luis Mora');
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('un mensaje respondido con texto sale con sinRespuesta en falso y marcado nulo', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(5));
      await sembrarRespuesta(cliente.id, id, 'Claro', hace(4));
      const fila = cuerpo<Pagina>(
        await get('/api/admin/mensajes?estado=RESPONDIDO'),
      ).elementos[0];
      expect(fila.sinRespuesta).toBe(false);
      const abierto = cuerpo<Abierto>(await get(`/api/admin/mensajes/${id}`));
      expect(abierto.mensaje.marcado).toBeNull();
    });

    it('un mensaje marcado da 409 al responder y al marcar de nuevo, con el nombre de quien marcó', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(2));
      const otroAdmin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      await nombrar(otroAdmin.id, 'Marta', 'Gil');
      expect((await marcar(id)).status).toBe(201);

      for (const r of [
        await responder(id, 'Tarde', firmarToken(otroAdmin.id)),
        await marcar(id, firmarToken(otroAdmin.id)),
        await marcar(id),
      ]) {
        expect(r.status).toBe(409);
        expect(comoError(r)).toMatchObject({
          codigo: 'MENSAJE_YA_RESPONDIDO',
          mensaje: 'Este mensaje ya fue respondido por Luis Mora',
        });
      }
      expect(await contarFilas()).toBe(2);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('marcar un mensaje ya respondido con texto da 409', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(2));
      await sembrarRespuesta(cliente.id, id, 'Ya', hace(1));
      const r = await marcar(id);
      expect(r.status).toBe(409);
      expect(comoError(r).codigo).toBe('MENSAJE_YA_RESPONDIDO');
      expect(await contarFilas()).toBe(2);
    });

    it('ignora un cuerpo enviado y marca igual', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(2));
      const r = await request(app.getHttpServer())
        .post(`/api/admin/mensajes/${id}/marca`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ contenido: 'No debe guardarse' });
      expect(r.status).toBe(201);
      const textos: { contenido: string | null }[] = await ds.query(
        `SELECT contenido FROM mensaje WHERE id_mensaje_original = $1`,
        [id],
      );
      expect(textos).toEqual([{ contenido: null }]);
    });

    it('404 con un id inexistente, inválido o el de una respuesta; no cambia nada', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(2));
      const idRespuesta = await sembrarRespuesta(cliente.id, id, 'Ya', hace(1));
      for (const x of [ID_INEXISTENTE, 'no-es-uuid', idRespuesta]) {
        const r = await marcar(x);
        expect({ x, estado: r.status }).toEqual({ x, estado: 404 });
        expect(comoError(r)).toMatchObject({
          codigo: 'NO_ENCONTRADO',
          mensaje: 'El mensaje no existe',
        });
      }
      expect(await contarFilas()).toBe(2);
    });

    it('cliente, root y administrador pendiente no marcan; sin sesión da 401', async () => {
      const cliente = await crearCuenta(ds);
      const id = await sembrarMensaje(cliente.id, 'Hola', hace(1));
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const pendiente = await crearAdministradorPendiente(ds);
      const sinSesion = await request(app.getHttpServer()).post(
        `/api/admin/mensajes/${id}/marca`,
      );
      expect(sinSesion.status).toBe(401);
      for (const [t, codigo] of [
        [firmarToken(cliente.id), 'PROHIBIDO'],
        [firmarToken(root.id), 'PROHIBIDO'],
        [firmarToken(pendiente.id), 'REGISTRO_PENDIENTE'],
      ]) {
        const r = await marcar(id, t);
        expect(r.status).toBe(403);
        expect(comoError(r).codigo).toBe(codigo);
      }
      expect(await contarFilas()).toBe(1);
      expect(await contarFilas('PENDIENTE')).toBe(1);
    });
  });
});
