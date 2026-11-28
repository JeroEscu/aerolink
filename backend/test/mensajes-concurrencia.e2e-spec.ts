import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CorreoService } from '../src/correo/correo.service';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Mensajería: concurrencia (e2e, PRU-7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;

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
  });

  it('(a) dos administradores responden a la vez: un 201 y un 409 con el nombre del primero, una sola respuesta y un solo correo', async () => {
    const cliente = await crearCuenta(ds);
    const idMensaje: { id_mensaje: string }[] = await ds.query(
      `INSERT INTO mensaje (id_cliente, contenido, estado)
       VALUES ($1, 'Necesito ayuda', 'PENDIENTE') RETURNING id_mensaje`,
      [cliente.id],
    );
    const id = idMensaje[0].id_mensaje;
    const admins = [];
    for (const [nombres, apellidos] of [
      ['Luis', 'Mora'],
      ['Marta', 'Gil'],
    ]) {
      const a = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      await ds.query(
        `UPDATE usuario SET nombres = $2, apellidos = $3 WHERE id_usuario = $1`,
        [a.id, nombres, apellidos],
      );
      admins.push({ ...a, nombre: `${nombres} ${apellidos}` });
    }

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM mensaje WHERE id_mensaje = $1 FOR NO KEY UPDATE`,
      [id],
    );
    let respuestas;
    try {
      const lanzar = (a: { id: string; nombre: string }) =>
        request(app.getHttpServer())
          .post(`/api/admin/mensajes/${id}/respuesta`)
          .set('Authorization', `Bearer ${firmarToken(a.id)}`)
          .send({ contenido: `Respuesta de ${a.nombre}` })
          .then((r) => r);
      const a = lanzar(admins[0]);
      const b = lanzar(admins[1]);
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      respuestas = await Promise.all([a, b]);
    } finally {
      await barrera.soltar();
    }

    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    const ganadora = respuestas.findIndex((r) => r.status === 201);
    const rechazada = respuestas[1 - ganadora].body as {
      codigo: string;
      mensaje: string;
    };
    expect(rechazada.codigo).toBe('MENSAJE_YA_RESPONDIDO');
    expect(rechazada.mensaje).toBe(
      `Este mensaje ya fue respondido por ${admins[ganadora].nombre}`,
    );

    const respuestasGuardadas: { id_administrador: string }[] = await ds.query(
      `SELECT id_administrador FROM mensaje WHERE id_mensaje_original = $1`,
      [id],
    );
    expect(respuestasGuardadas).toEqual([
      { id_administrador: admins[ganadora].id },
    ]);
    const original: { estado: string }[] = await ds.query(
      `SELECT estado FROM mensaje WHERE id_mensaje = $1`,
      [id],
    );
    expect(original[0].estado).toBe('RESPONDIDO');
    await correo.esperarPendientes();
    expect(correo.correosEnMemoria()).toHaveLength(1);
  }, 60_000);

  it('(b) con 2 pendientes, dos envíos simultáneos dejan 3: un 201 y un 409 LIMITE_MENSAJES_PENDIENTES', async () => {
    const cliente = await crearCuenta(ds);
    const token = firmarToken(cliente.id);
    for (const n of [1, 2]) {
      await ds.query(
        `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, $2, 'PENDIENTE')`,
        [cliente.id, `Pendiente ${n}`],
      );
    }

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
      [cliente.id],
    );
    let respuestas;
    try {
      // `.then` envía la petición sin esperar su respuesta.
      const lanzar = (contenido: string) =>
        request(app.getHttpServer())
          .post('/api/mensajes')
          .set('Authorization', `Bearer ${token}`)
          .send({ contenido })
          .then((r) => r);
      const a = lanzar('Envío A');
      const b = lanzar('Envío B');
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      respuestas = await Promise.all([a, b]);
    } finally {
      await barrera.soltar();
    }

    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    const rechazada = respuestas.find((r) => r.status === 409);
    expect((rechazada?.body as { codigo: string }).codigo).toBe(
      'LIMITE_MENSAJES_PENDIENTES',
    );
    const pendientes: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM mensaje
       WHERE id_cliente = $1 AND estado = 'PENDIENTE'`,
      [cliente.id],
    );
    expect(pendientes[0].n).toBe('3');
  }, 60_000);
});
