import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { TareaVencimientoService } from '../src/reservas/tarea-vencimiento.service';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearReserva,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios, viajeroValido } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

describe('Reservas: vencimiento (e2e, CU-19, HU-15 R4)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tarea: TareaVencimientoService;
  let disponibilidad: DisponibilidadService;
  let correo: CorreoService;
  let idCliente: string;
  let token: string;
  let vuelo: number;

  const http = () => request(app.getHttpServer());
  const auth = (tk = token) => ({ Authorization: `Bearer ${tk}` });

  const estadoDe = async (id: string) => {
    const f: { estado: string }[] = await ds.query(
      `SELECT estado FROM reserva WHERE id_reserva = $1`,
      [id],
    );
    return f[0].estado;
  };

  /** RESERVADA con el plazo vencido hace una hora y dos tiquetes, sin guardarla como VENCIDA. */
  const reservaVencida = () =>
    crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(-1),
      tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
    });

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    tarea = app.get(TareaVencimientoService);
    disponibilidad = app.get(DisponibilidadService);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    const c = await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) });
    idCliente = c.id;
    token = firmarToken(c.id);
    vuelo = (await crearVuelo(ds)).codigo;
  });

  it('R4.1 y R4.3: solo la RESERVADA con vencimiento pasado pasa a VENCIDA; es idempotente y no envía correo', async () => {
    const vencida = await reservaVencida();
    const vigente = await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(5),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const pagada = await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const cancelada = await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.CANCELADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const yaVencida = await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.VENCIDA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const carrito = await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.EN_CARRITO,
      tiquetes: [],
    });

    expect(await tarea.registrarVencidas()).toBe(1);

    expect(await estadoDe(vencida.id)).toBe('VENCIDA');
    expect(await estadoDe(vigente.id)).toBe('RESERVADA');
    expect(await estadoDe(pagada.id)).toBe('PAGADA');
    expect(await estadoDe(cancelada.id)).toBe('CANCELADA');
    expect(await estadoDe(yaVencida.id)).toBe('VENCIDA');
    expect(await estadoDe(carrito.id)).toBe('EN_CARRITO');
    // Los tiquetes siguen ahí: solo cambia el estado.
    const t: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM tiquete WHERE id_reserva = $1`,
      [vencida.id],
    );
    expect(t[0].n).toBe('2');

    // Segunda corrida: nada más cambia.
    expect(await tarea.registrarVencidas()).toBe(0);
    expect(await estadoDe(vigente.id)).toBe('RESERVADA');

    await correo.esperarPendientes();
    expect(correo.correosEnMemoria()).toHaveLength(0);
  });

  it('R4.2: una vencida sin guardar no cuenta en cupos, J3, J4 ni en la lista', async () => {
    // Una vencida con 5 tiquetes: ocuparía 5 cupos de la económica y llenaría J3.
    const documento = '88888888';
    const idViajero = await crearViajero(ds, {
      tipoDocumento: 'CEDULA_CIUDADANIA',
      documento,
    });
    await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(-0.5),
      tiquetes: [
        { clase: Clase.ECONOMICA },
        { clase: Clase.ECONOMICA },
        { clase: Clase.ECONOMICA },
        { clase: Clase.ECONOMICA },
        { clase: Clase.ECONOMICA },
      ],
      idsViajero: [idViajero],
    });

    // Cupos: todos libres.
    expect(
      (await disponibilidad.cuposDisponibles(vuelo))[Clase.ECONOMICA],
    ).toBe(125);
    // Lista: vacía.
    const lista = await http().get('/api/reservas').set(auth());
    expect((lista.body as { total: number }).total).toBe(0);
    // J4 en la validación de viajeros: el documento no cuenta.
    const validacion = await http()
      .post('/api/reservas/validacion-viajeros')
      .set(auth())
      .send({
        vuelos: [vuelo],
        viajeros: [viajeroValido({ documento })],
      });
    expect(validacion.status).toBe(204);
    // J3: puede reservar 5 de nuevo (con el mismo documento para el primero).
    const precio = '100000';
    const confirmar = await http()
      .post('/api/reservas')
      .set(auth())
      .send({
        vuelos: [{ codigo: vuelo, clase: 'ECONOMICA', precioTiquete: precio }],
        viajeros: [
          viajeroValido({ documento }),
          viajeroValido(),
          viajeroValido(),
          viajeroValido(),
          viajeroValido(),
        ],
      });
    expect(confirmar.status).toBe(201);
    const cuerpo = confirmar.body as { reservas: { codigo: string }[] };
    expect(cuerpo.reservas).toHaveLength(1);
    // Y la vencida sigue sin cancelarse ni aparecer, aunque la tarea no haya corrido.
    const e = await http().get('/api/reservas').set(auth());
    expect((e.body as { total: number }).total).toBe(1);
  });

  it('R4.2: ya vencida pero sin guardar sigue visible en el detalle como VENCIDA', async () => {
    const r = await reservaVencida();
    const d = await http().get(`/api/reservas/${r.id}`).set(auth());
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ etiqueta: 'VENCIDA', puedeCancelar: false });
    const noEncontrada = await http()
      .get('/api/reservas/00000000-0000-4000-8000-000000000000')
      .set(auth());
    expect((noEncontrada.body as CuerpoError).codigo).toBe('NO_ENCONTRADO');
  });

  it('R4.3: una corrida con la reserva vigente a punto de vencer no la toca', async () => {
    const r = await crearReserva(ds, {
      codigoVuelo: vuelo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(0.5),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    expect(await tarea.registrarVencidas()).toBe(0);
    expect(await estadoDe(r.id)).toBe('RESERVADA');
  });
});
