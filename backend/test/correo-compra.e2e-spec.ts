import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios, viajeroValido } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

describe('Correos de la compra (e2e, HU-17 C6, K6)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const post = (ruta: string, cuerpo: object) =>
    request(app.getHttpServer())
      .post(`/api${ruta}`)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  const enviados = async () => {
    await correo.esperarPendientes();
    return correo.correosEnMemoria();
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
    const cliente = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
      correo: 'camila@correo.co',
    });
    idCliente = cliente.id;
    token = firmarToken(cliente.id);
    tarjeta = await crearTarjeta(ds, idCliente, 5_000_000);
  });

  it('C6.2: el comprador recibe el correo con el total y cada viajero, el suyo sin total', async () => {
    const v = await crearVuelo(ds);
    const r = await post('/pagos/directo', {
      idTarjeta: tarjeta,
      vuelos: [
        { codigo: v.codigo, clase: 'ECONOMICA', precioTiquete: '100000' },
      ],
      viajeros: [
        viajeroValido({ nombres: 'Ana', correo: 'ana@viajeros.co' }),
        viajeroValido({ nombres: 'Luis', correo: 'luis@viajeros.co' }),
      ],
    });
    expect(r.status).toBe(201);
    const codigo = (r.body as { compras: { codigo: string }[] }).compras[0]
      .codigo;
    const correos = await enviados();
    expect(correos.map((c) => c.para).sort()).toEqual([
      'ana@viajeros.co',
      'camila@correo.co',
      'luis@viajeros.co',
    ]);
    const comprador = correos.find((c) => c.para === 'camila@correo.co');
    expect(comprador?.asunto).toBe(
      `Tu compra ${codigo} · Vuelo ${v.codigo} Pereira → Bogotá`,
    );
    expect(comprador?.html).toContain(codigo);
    expect(comprador?.html).toContain('Total pagado: $ 200.000');
    expect(comprador?.html).toContain('UTC-5');
    expect(comprador?.html).toContain('Ana Pérez, Luis Pérez');
    expect(comprador?.html).toContain('El asiento lo eliges en el check-in.');
    for (const para of ['ana@viajeros.co', 'luis@viajeros.co']) {
      const c = correos.find((x) => x.para === para);
      expect(c?.html).toContain(codigo);
      expect(c?.html).not.toContain('Total pagado');
    }
  });

  it('C6.3: una dirección repetida entre viajeros recibe un solo correo, y si es la del comprador recibe el del comprador (con total)', async () => {
    const v = await crearVuelo(ds);
    const r = await post('/pagos/directo', {
      idTarjeta: tarjeta,
      vuelos: [
        { codigo: v.codigo, clase: 'ECONOMICA', precioTiquete: '100000' },
      ],
      viajeros: [
        viajeroValido({ correo: 'compartido@viajeros.co' }),
        viajeroValido({ correo: ' Compartido@Viajeros.co ' }),
        viajeroValido({ correo: 'camila@correo.co' }),
      ],
    });
    expect(r.status).toBe(201);
    const correos = await enviados();
    expect(correos.map((c) => c.para).sort()).toEqual([
      'camila@correo.co',
      'compartido@viajeros.co',
    ]);
    expect(correos.find((c) => c.para === 'camila@correo.co')?.html).toContain(
      'Total pagado',
    );
    expect(
      correos.find((c) => c.para === 'compartido@viajeros.co')?.html,
    ).not.toContain('Total pagado');
  });

  it('C6.4: ida y vuelta pagados desde el carrito mandan un correo por cada código', async () => {
    const a = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Medellín' });
    const b = await crearVuelo(ds, { origen: 'Medellín', destino: 'Bogotá' });
    const idA = await crearItemCarrito(ds, {
      codigoVuelo: a.codigo,
      idCliente,
    });
    const idB = await crearItemCarrito(ds, {
      codigoVuelo: b.codigo,
      idCliente,
    });
    const r = await post('/pagos/carrito', {
      idTarjeta: tarjeta,
      items: [
        {
          id: idA,
          precioTiquete: '100000',
          viajeros: [viajeroValido({ correo: 'ana@viajeros.co' })],
        },
        {
          id: idB,
          precioTiquete: '100000',
          viajeros: [viajeroValido({ correo: 'ana@viajeros.co' })],
        },
      ],
    });
    expect(r.status).toBe(201);
    const codigos = (r.body as { compras: { codigo: string }[] }).compras.map(
      (c) => c.codigo,
    );
    expect(codigos).toHaveLength(2);
    const correos = await enviados();
    expect(correos).toHaveLength(4);
    for (const codigo of codigos) {
      const deEste = correos.filter((c) => c.asunto.includes(codigo));
      expect(deEste.map((c) => c.para).sort()).toEqual([
        'ana@viajeros.co',
        'camila@correo.co',
      ]);
    }
  });

  it('C6.5: el pago de una reserva también envía los correos con su código', async () => {
    const v = await crearVuelo(ds);
    const res = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const r = await post('/pagos/reservas', {
      idTarjeta: tarjeta,
      reservas: [res.id],
    });
    expect(r.status).toBe(201);
    const correos = await enviados();
    // El viajero de la fábrica tiene su propio correo: comprador y viajero.
    expect(correos).toHaveLength(2);
    expect(correos.every((c) => c.asunto.includes(res.codigo))).toBe(true);
    expect(correos.find((c) => c.para === 'camila@correo.co')?.html).toContain(
      'Total pagado: $ 100.000',
    );
  });

  it('un pago rechazado no envía ningún correo', async () => {
    const v = await crearVuelo(ds);
    const r = await post('/pagos/directo', {
      idTarjeta: tarjeta,
      vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA', precioTiquete: '1' }],
      viajeros: [viajeroValido()],
    });
    expect(r.status).toBe(409);
    expect(await enviados()).toHaveLength(0);
  });

  it('F1: si el correo falla, la compra queda hecha', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const enviar = jest.spyOn(correo, 'enviar').mockImplementation(() => {
      throw new Error('sin red');
    });
    const v = await crearVuelo(ds);
    const r = await post('/pagos/directo', {
      idTarjeta: tarjeta,
      vuelos: [
        { codigo: v.codigo, clase: 'ECONOMICA', precioTiquete: '100000' },
      ],
      viajeros: [viajeroValido()],
    });
    expect(r.status).toBe(201);
    expect(enviar).toHaveBeenCalled();
    const filas: { estado: string }[] = await ds.query(
      `SELECT estado FROM reserva`,
    );
    expect(filas).toEqual([{ estado: 'PAGADA' }]);
    enviar.mockRestore();
  });
});
