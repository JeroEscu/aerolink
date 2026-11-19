import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearReserva, crearVuelo } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import {
  nacidoHaceAnios,
  ocuparCupos,
  viajeroValido,
} from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface ReservaRespuesta {
  id: string;
  codigo: string;
  etiqueta: string;
  puedeCancelar: boolean;
  fechaCancelacion: string | null;
  pasajeros: number;
}

interface FilaEstado {
  estado: string;
  fecha_cancelacion: Date | null;
}

describe('Reservas: cancelar (e2e, HU-16 R6)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let idCliente: string;
  let token: string;
  let codigoVuelo: number;

  const cancelar = (id: string, tk: string | null = token) => {
    const r = request(app.getHttpServer()).post(
      `/api/reservas/${id}/cancelacion`,
    );
    if (tk) {
      r.set('Authorization', `Bearer ${tk}`);
    }
    return r;
  };

  const confirmar = (cuerpo: Record<string, unknown>, tk = token) =>
    request(app.getHttpServer())
      .post('/api/reservas')
      .set('Authorization', `Bearer ${tk}`)
      .send(cuerpo);

  const filaDe = async (id: string): Promise<FilaEstado> => {
    const f: FilaEstado[] = await ds.query(
      `SELECT estado, fecha_cancelacion FROM reserva WHERE id_reserva = $1`,
      [id],
    );
    return f[0];
  };

  const reservar = (
    estado: EstadoReserva,
    opciones: { vencimiento?: Date; cliente?: string } = {},
  ) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente: opciones.cliente ?? idCliente,
      estado,
      fechaVencimiento:
        estado === EstadoReserva.RESERVADA
          ? (opciones.vencimiento ?? enHoras(10))
          : undefined,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 100000 },
        { clase: Clase.ECONOMICA, precioPagado: 100000 },
      ],
    });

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
    const c = await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) });
    idCliente = c.id;
    token = firmarToken(c.id);
    codigoVuelo = (await crearVuelo(ds)).codigo;
  });

  it('R6.3: cancela una reserva vigente, deja CANCELADA con su fecha, sin correo, y sale de la lista', async () => {
    const r = await reservar(EstadoReserva.RESERVADA);
    const res = await cancelar(r.id);
    expect(res.status).toBe(200);
    const cuerpo = res.body as ReservaRespuesta;
    expect(cuerpo).toMatchObject({
      id: r.id,
      codigo: r.codigo,
      etiqueta: 'CANCELADA',
      puedeCancelar: false,
      pasajeros: 2,
    });
    expect(cuerpo.fechaCancelacion).not.toBeNull();
    const fila = await filaDe(r.id);
    expect(fila.estado).toBe('CANCELADA');
    expect(fila.fecha_cancelacion).not.toBeNull();
    expect(correo.correosEnMemoria()).toHaveLength(0);

    const lista = await request(app.getHttpServer())
      .get('/api/reservas')
      .set('Authorization', `Bearer ${token}`);
    expect((lista.body as { total: number }).total).toBe(0);
    const detalle = await request(app.getHttpServer())
      .get(`/api/reservas/${r.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detalle.status).toBe(200);
    expect((detalle.body as ReservaRespuesta).etiqueta).toBe('CANCELADA');
  });

  it('R6.3 y R6.7: libera los cupos, J3 y J4, y se puede reservar de nuevo con los mismos viajeros', async () => {
    const relleno = await crearCuenta(ds);
    await ocuparCupos(ds, codigoVuelo, Clase.ECONOMICA, 120, relleno.id);
    const viajeros = Array.from({ length: 5 }, () => viajeroValido());
    const cuerpo = {
      vuelos: [
        { codigo: codigoVuelo, clase: 'ECONOMICA', precioTiquete: '100000' },
      ],
      viajeros,
    };
    const creada = await confirmar(cuerpo);
    expect(creada.status).toBe(201);
    const disponibilidad = app.get(DisponibilidadService);
    expect((await disponibilidad.cuposDisponibles(codigoVuelo)).ECONOMICA).toBe(
      0,
    );
    // Con la reserva viva, J3 y J4 la cuentan.
    const repetida = await confirmar(cuerpo);
    expect(repetida.status).toBe(409);

    const id = (creada.body as { reservas: { id: string }[] }).reservas[0].id;
    expect((await cancelar(id)).status).toBe(200);
    expect((await disponibilidad.cuposDisponibles(codigoVuelo)).ECONOMICA).toBe(
      5,
    );

    const de_nuevo = await confirmar(cuerpo);
    expect(de_nuevo.status).toBe(201);
    expect((await disponibilidad.cuposDisponibles(codigoVuelo)).ECONOMICA).toBe(
      0,
    );
  });

  it('R6.4: una reserva vencida sin guardar responde 409 RESERVA_VENCIDA, queda VENCIDA y no se cancela', async () => {
    const r = await reservar(EstadoReserva.RESERVADA, {
      vencimiento: enHoras(-1),
    });
    const res = await cancelar(r.id);
    expect(res.status).toBe(409);
    const e = res.body as CuerpoError;
    expect(e.codigo).toBe('RESERVA_VENCIDA');
    expect(e.mensaje).toMatch(
      new RegExp(
        `^La reserva ${r.codigo} ya venció\\. Superó su plazo de pago \\(\\d{2}/\\d{2}/\\d{4} a las \\d{2}:\\d{2}\\)\\. Ya no se puede cancelar\\.$`,
      ),
    );
    const fila = await filaDe(r.id);
    expect(fila.estado).toBe('VENCIDA');
    expect(fila.fecha_cancelacion).toBeNull();
    expect(correo.correosEnMemoria()).toHaveLength(0);
  });

  it('R6.5: una reserva ya VENCIDA responde 409 RESERVA_VENCIDA y no cambia', async () => {
    const r = await reservar(EstadoReserva.VENCIDA);
    const res = await cancelar(r.id);
    expect(res.status).toBe(409);
    expect((res.body as CuerpoError).codigo).toBe('RESERVA_VENCIDA');
    expect((await filaDe(r.id)).estado).toBe('VENCIDA');
  });

  it('R6.5: una reserva ya CANCELADA responde 409 RESERVA_NO_CANCELABLE y conserva su fecha', async () => {
    const r = await reservar(EstadoReserva.RESERVADA);
    expect((await cancelar(r.id)).status).toBe(200);
    const antes = await filaDe(r.id);
    const res = await cancelar(r.id);
    expect(res.status).toBe(409);
    const e = res.body as CuerpoError;
    expect(e.codigo).toBe('RESERVA_NO_CANCELABLE');
    expect(e.mensaje).toBe(`La reserva ${r.codigo} ya está cancelada.`);
    const despues = await filaDe(r.id);
    expect(despues.fecha_cancelacion).toEqual(antes.fecha_cancelacion);
  });

  it('R6.5: PAGADA, EN_CARRITO, ajena, inexistente o con id que no es UUID responden 404 y no cambian', async () => {
    const pagada = await reservar(EstadoReserva.PAGADA);
    const carrito = await reservar(EstadoReserva.EN_CARRITO);
    const otro = await crearCuenta(ds);
    const ajena = await reservar(EstadoReserva.RESERVADA, {
      cliente: otro.id,
    });
    for (const id of [
      pagada.id,
      carrito.id,
      ajena.id,
      '00000000-0000-4000-8000-000000000000',
      'no-es-uuid',
    ]) {
      const res = await cancelar(id);
      expect(res.status).toBe(404);
      const e = res.body as CuerpoError;
      expect(e.codigo).toBe('NO_ENCONTRADO');
      expect(e.mensaje).toBe('No encontramos esa reserva.');
    }
    expect((await filaDe(pagada.id)).estado).toBe('PAGADA');
    expect((await filaDe(ajena.id)).estado).toBe('RESERVADA');
  });

  it('K7: sin sesión 401; administrador 403', async () => {
    const r = await reservar(EstadoReserva.RESERVADA);
    expect((await cancelar(r.id, null)).status).toBe(401);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    const res = await cancelar(r.id, firmarToken(admin.id));
    expect(res.status).toBe(403);
    expect((await filaDe(r.id)).estado).toBe('RESERVADA');
  });
});
