import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TareaRealizadoService } from '../src/vuelos/tarea-realizado.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearVuelo } from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA_MS = 3_600_000;

describe('Tarea de vuelos REALIZADO (e2e, CU-15)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tarea: TareaRealizadoService;

  const estadoYVersion = async (codigo: number) => {
    const filas: { estado: string; version: number }[] = await ds.query(
      `SELECT estado, version FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    return filas[0];
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    tarea = app.get(TareaRealizadoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  it('B3.1: solo el PROGRAMADO con salida pasada pasa a REALIZADO y su versión sube en 1', async () => {
    const pasado = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA_MS),
    });
    const futuro = await crearVuelo(ds, {
      salida: new Date(Date.now() + 24 * HORA_MS),
    });
    const cancelado = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA_MS),
      estado: EstadoVuelo.CANCELADO,
    });
    const realizado = await crearVuelo(ds, {
      salida: new Date(Date.now() - 2 * HORA_MS),
      estado: EstadoVuelo.REALIZADO,
    });

    expect(await tarea.registrarRealizados()).toBe(1);

    expect(await estadoYVersion(pasado.codigo)).toEqual({
      estado: 'REALIZADO',
      version: 2,
    });
    expect(await estadoYVersion(futuro.codigo)).toEqual({
      estado: 'PROGRAMADO',
      version: 1,
    });
    expect(await estadoYVersion(cancelado.codigo)).toEqual({
      estado: 'CANCELADO',
      version: 1,
    });
    expect(await estadoYVersion(realizado.codigo)).toEqual({
      estado: 'REALIZADO',
      version: 1,
    });
  });

  it('B3.2: una segunda corrida no cambia nada', async () => {
    const pasado = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA_MS),
    });
    await tarea.registrarRealizados();
    expect(await tarea.registrarRealizados()).toBe(0);
    expect(await estadoYVersion(pasado.codigo)).toEqual({
      estado: 'REALIZADO',
      version: 2,
    });
  });
});
