import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { CorreoService } from '../src/correo/correo.service';
import { RecomendacionesService } from '../src/recomendaciones/recomendaciones.service';
import { TareaRecomendacionesService } from '../src/recomendaciones/tarea-recomendaciones.service';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta, CuentaCreada } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const DIA = 24 * 3_600_000;
const en = (dias: number) => new Date(Date.now() + dias * DIA);
const haceHoras = (horas: number) => new Date(Date.now() - horas * 3_600_000);
const ASUNTO = 'Tenemos vuelos recomendados para ti';

describe('Tarea de recomendaciones y correo (e2e, HU-27 criterio 8)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let servicio: RecomendacionesService;
  let tarea: TareaRecomendacionesService;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
    servicio = app.get(RecomendacionesService);
    tarea = app.get(TareaRecomendacionesService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
  });

  const correos = () =>
    correo.correosEnMemoria().filter((c) => c.asunto === ASUNTO);
  const filasDe = async (idCliente: string) =>
    Number(
      (
        await ds.query<{ n: string }[]>(
          `SELECT count(*) AS n FROM recomendacion WHERE id_cliente = $1`,
          [idCliente],
        )
      )[0].n,
    );

  /** Cliente con historial (búsqueda con origen Pereira) y un vuelo para recomendar. */
  async function crearCliente(
    estado = EstadoUsuario.ACTIVO,
  ): Promise<CuentaCreada> {
    const cuenta = await crearCuenta(ds, { estado });
    await ds.query(
      `INSERT INTO busqueda (id_cliente, criterios, fecha_hora) VALUES ($1, $2::jsonb, now())`,
      [
        cuenta.id,
        JSON.stringify({ origen: (await ciudadPorNombre(ds, 'Pereira')).id }),
      ],
    );
    // Inactivo desde hace 2 días (RC4).
    await ds.query(
      `UPDATE usuario SET fecha_ultima_actividad = $2 WHERE id_usuario = $1`,
      [cuenta.id, haceHoras(48)],
    );
    return cuenta;
  }
  /** Deja una recomendación sin ver, sin enviar y calculada (como lo haría la tarea). */
  const recomendar = (idCliente: string) =>
    servicio.calcularParaCliente(idCliente, { forzar: true, vista: false });
  const fecha = (idCliente: string) =>
    ds.query<{ f: Date | null }[]>(
      `SELECT fecha_calculo_recomendacion AS f FROM cliente WHERE id_cliente = $1`,
      [idCliente],
    );

  it('calcula, guarda y envía un único correo con la lista y los enlaces; una segunda corrida no recalcula ni reenvía', async () => {
    const cuenta = await crearCliente();
    const a = await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
    const b = await crearVuelo(ds, { destino: 'Cali', salida: en(4) });

    const resumen = await tarea.ejecutar();
    await correo.esperarPendientes();

    expect(resumen).toEqual({ calculadas: 1, guardadas: 1, correos: 1 });
    const enviados = correos();
    expect(enviados).toHaveLength(1);
    expect(enviados[0].para).toBe(cuenta.correo);
    const html = enviados[0].html;
    expect(html).toContain('Pereira → Medellín');
    expect(html).toContain('Pereira → Cali');
    expect(html).toContain('$100.000');
    for (const v of [a, b]) {
      expect(html).toContain(`/vuelos/${v.codigo}"`);
    }
    expect(html).toMatch(/href="[^"]+\/recomendaciones"/);
    const fila: {
      vista: boolean;
      notificada_por_correo: boolean;
      fecha_notificacion: Date | null;
    }[] = await ds.query(
      `SELECT vista, notificada_por_correo, fecha_notificacion FROM recomendacion WHERE id_cliente = $1`,
      [cuenta.id],
    );
    expect(fila).toHaveLength(1);
    expect(fila[0].vista).toBe(false);
    expect(fila[0].notificada_por_correo).toBe(true);
    expect(fila[0].fecha_notificacion).not.toBeNull();

    const segunda = await tarea.ejecutar();
    await correo.esperarPendientes();
    expect(segunda).toEqual({ calculadas: 0, guardadas: 0, correos: 0 });
    expect(correos()).toHaveLength(1);
    expect(await filasDe(cuenta.id)).toBe(1);
  });

  it('no calcula a quien no tiene historial', async () => {
    const cuenta = await crearCuenta(ds);
    await crearVuelo(ds, { destino: 'Medellín' });
    const resumen = await tarea.ejecutar();
    expect(resumen.calculadas).toBe(0);
    expect((await fecha(cuenta.id))[0].f).toBeNull();
    expect(correos()).toHaveLength(0);
  });

  it('a un BLOQUEADO le calcula (P10) pero no le envía correo (RV16)', async () => {
    const cuenta = await crearCliente(EstadoUsuario.BLOQUEADO);
    await crearVuelo(ds, { destino: 'Medellín' });
    const resumen = await tarea.ejecutar();
    await correo.esperarPendientes();
    expect(resumen).toEqual({ calculadas: 1, guardadas: 1, correos: 0 });
    expect(await filasDe(cuenta.id)).toBe(1);
    expect(correos()).toHaveLength(0);
  });

  describe('sin correo cuando falla una condición', () => {
    beforeEach(async () => {
      await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
    });

    it('el cliente está conectado hace poco (menos de 24 h)', async () => {
      const cuenta = await crearCliente();
      await ds.query(
        `UPDATE usuario SET fecha_ultima_actividad = $2 WHERE id_usuario = $1`,
        [cuenta.id, haceHoras(23)],
      );
      await tarea.ejecutar();
      await correo.esperarPendientes();
      expect(await filasDe(cuenta.id)).toBe(1);
      expect(correos()).toHaveLength(0);
    });

    it('compró en los últimos 7 días, aunque después cancelara (P8a)', async () => {
      const cuenta = await crearCliente();
      const otro = await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Bogotá',
        salida: en(-3),
      });
      await crearReserva(ds, {
        idCliente: cuenta.id,
        codigoVuelo: otro.codigo,
        estado: EstadoReserva.CANCELADA,
        fechaPago: haceHoras(24 * 3),
        tiquetes: [],
      });
      // La reserva cancelada guarda su fecha de pago (P8a).
      await ds.query(
        `UPDATE reserva SET fecha_pago = $2 WHERE id_cliente = $1`,
        [cuenta.id, haceHoras(24 * 3)],
      );
      await tarea.ejecutar();
      await correo.esperarPendientes();
      expect(await filasDe(cuenta.id)).toBe(1);
      expect(correos()).toHaveLength(0);
    });

    it('recibió un correo de recomendaciones hace menos de 7 días', async () => {
      const cuenta = await crearCliente();
      await ds.query(
        `INSERT INTO recomendacion (id_cliente, fecha_generacion, vista, notificada_por_correo, fecha_notificacion)
         VALUES ($1, $2, true, true, $2)`,
        [cuenta.id, haceHoras(24 * 3)],
      );
      await tarea.ejecutar();
      await correo.esperarPendientes();
      expect(await filasDe(cuenta.id)).toBe(2);
      expect(correos()).toHaveLength(0);
    });

    it('la recomendación ya está vista (P4)', async () => {
      const cuenta = await crearCliente();
      await recomendar(cuenta.id);
      await servicio.marcarVista(cuenta.id);
      await tarea.ejecutar();
      await correo.esperarPendientes();
      expect(correos()).toHaveLength(0);
    });

    it('no trae un vuelo distinto de los del último correo', async () => {
      const cuenta = await crearCliente();
      const enviado: { id_recomendacion: string }[] = await ds.query(
        `INSERT INTO recomendacion (id_cliente, fecha_generacion, vista, notificada_por_correo, fecha_notificacion)
         VALUES ($1, $2, true, true, $2) RETURNING id_recomendacion`,
        [cuenta.id, haceHoras(24 * 10)],
      );
      // Los mismos vuelos que va a recomendar ahora.
      const vuelos: { codigo_vuelo: number }[] = await ds.query(
        `SELECT codigo_vuelo FROM vuelo`,
      );
      for (const v of vuelos) {
        await ds.query(
          `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje) VALUES ($1, $2, 2)`,
          [enviado[0].id_recomendacion, v.codigo_vuelo],
        );
      }
      const resumen = await tarea.ejecutar();
      await correo.esperarPendientes();
      // No es «nueva» (RC3): no se guarda otra y no hay correo.
      expect(resumen.guardadas).toBe(0);
      expect(correos()).toHaveLength(0);
    });
  });

  it('un vuelo nuevo respecto del último correo sí lo envía (pasados 7 días)', async () => {
    const cuenta = await crearCliente();
    const viejo = await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
    const enviado: { id_recomendacion: string }[] = await ds.query(
      `INSERT INTO recomendacion (id_cliente, fecha_generacion, vista, notificada_por_correo, fecha_notificacion)
       VALUES ($1, $2, true, true, $2) RETURNING id_recomendacion`,
      [cuenta.id, haceHoras(24 * 10)],
    );
    await ds.query(
      `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje) VALUES ($1, $2, 2)`,
      [enviado[0].id_recomendacion, viejo.codigo],
    );
    const nuevo = await crearVuelo(ds, { destino: 'Cali', salida: en(4) });
    await tarea.ejecutar();
    await correo.esperarPendientes();
    expect(correos()).toHaveLength(1);
    expect(correos()[0].html).toContain(`/vuelos/${nuevo.codigo}"`);
  });

  it('el correo no sale por buscar, abrir ni actualizar', async () => {
    const cuenta = await crearCliente();
    await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
    const token = firmarToken(cuenta.id);
    await request(app.getHttpServer())
      .get('/api/vuelos')
      .query({ origen: (await ciudadPorNombre(ds, 'Pereira')).id })
      .set('Authorization', `Bearer ${token}`);
    for (const ruta of ['apertura', 'actualizacion', 'seccion']) {
      await request(app.getHttpServer())
        .post(`/api/recomendaciones/${ruta}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    }
    await correo.esperarPendientes();
    expect(correos()).toHaveLength(0);
  });

  it('un fallo del correo no deshace la recomendación (F1)', async () => {
    const cuenta = await crearCliente();
    await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
    const espia = jest
      .spyOn(correo, 'enviar')
      .mockImplementation(() => undefined);
    try {
      const resumen = await tarea.ejecutar();
      expect(resumen.correos).toBe(1);
    } finally {
      espia.mockRestore();
    }
    expect(await filasDe(cuenta.id)).toBe(1);
  });

  it('dos corridas simultáneas mandan un solo correo', async () => {
    const cuenta = await crearCliente();
    await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
    await recomendar(cuenta.id);
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
      [cuenta.id],
    );
    let resumenes;
    try {
      const a = tarea.ejecutar();
      const b = tarea.ejecutar();
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      resumenes = await Promise.all([a, b]);
    } finally {
      await barrera.soltar();
    }
    await correo.esperarPendientes();
    expect(resumenes.reduce((n, r) => n + r.correos, 0)).toBe(1);
    expect(correos()).toHaveLength(1);
  });
});
