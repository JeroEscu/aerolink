import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { precioVueloSql } from '../src/vuelos/dominio/precio';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearPromocion, crearVuelo } from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

interface Precio {
  promocion: number | null;
  ECONOMICA: number;
  PRIMERA: number;
}

const HORA_MS = 3_600_000;

/**
 * Precio con promoción contra PostgreSQL real (HU-13, criterios 5 y 7). La
 * misma tabla de casos la repite el espejo del frontend.
 */
describe('Precio con promoción en SQL (e2e, HU-13)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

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
  });

  async function precio(codigo: number): Promise<Precio> {
    const filas: {
      promocion: number | null;
      precio_economica: string;
      precio_primera: string;
    }[] = await ds.query(
      `SELECT ${precioVueloSql('v')} FROM vuelo v WHERE v.codigo_vuelo = $1`,
      [codigo],
    );
    return {
      promocion: filas[0].promocion,
      ECONOMICA: Number(filas[0].precio_economica),
      PRIMERA: Number(filas[0].precio_primera),
    };
  }

  it('sin promoción el precio es el costo base y el porcentaje es nulo', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 210000,
      costoPrimera: 480000,
    });
    expect(await precio(v.codigo)).toEqual({
      promocion: null,
      ECONOMICA: 210000,
      PRIMERA: 480000,
    });
  });

  it('con 10 % y 25 % activas aplica solo 25 %, sin acumular (criterio 5)', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 210000,
      costoPrimera: 480000,
    });
    await crearPromocion(ds, v.codigo, 10);
    await crearPromocion(ds, v.codigo, 25);
    expect(await precio(v.codigo)).toEqual({
      promocion: 25,
      ECONOMICA: 157500,
      PRIMERA: 360000,
    });
  });

  it.each([
    // costo, porcentaje, final esperado
    [205001, 15, 174251], // 174.250,85 redondeado
    [1000010, 15, 850009], // 850.008,5: el .5 sube
    [210000, 25, 157500],
    [480000, 25, 360000],
    [100000, 1, 99000],
    [100000, 90, 10000],
    [99999, 50, 50000], // 49.999,5: el .5 sube
  ])('costo %i con %i %% queda en %i', async (costo, porcentaje, esperado) => {
    const v = await crearVuelo(ds, {
      costoEconomica: costo,
      costoPrimera: costo,
    });
    await crearPromocion(ds, v.codigo, porcentaje);
    expect(await precio(v.codigo)).toEqual({
      promocion: porcentaje,
      ECONOMICA: esperado,
      PRIMERA: esperado,
    });
  });

  it('una promoción desactivada no aplica; la siguiente activa sí', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 200000,
      costoPrimera: 400000,
    });
    await crearPromocion(ds, v.codigo, 40, false);
    expect(await precio(v.codigo)).toMatchObject({ promocion: null });
    await crearPromocion(ds, v.codigo, 10);
    expect(await precio(v.codigo)).toEqual({
      promocion: 10,
      ECONOMICA: 180000,
      PRIMERA: 360000,
    });
  });

  it('un vuelo CANCELADO con la marca activa no tiene promoción (criterio 7)', async () => {
    const v = await crearVuelo(ds, {
      estado: EstadoVuelo.CANCELADO,
      costoEconomica: 200000,
      costoPrimera: 400000,
    });
    await crearPromocion(ds, v.codigo, 30);
    expect(await precio(v.codigo)).toEqual({
      promocion: null,
      ECONOMICA: 200000,
      PRIMERA: 400000,
    });
  });

  it('un PROGRAMADO con salida pasada, aunque la tarea no haya corrido, no tiene promoción (criterio 7)', async () => {
    const v = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA_MS),
      costoEconomica: 200000,
      costoPrimera: 400000,
    });
    await crearPromocion(ds, v.codigo, 30);
    expect(await precio(v.codigo)).toEqual({
      promocion: null,
      ECONOMICA: 200000,
      PRIMERA: 400000,
    });
  });
});
