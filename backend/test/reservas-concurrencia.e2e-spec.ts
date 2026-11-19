import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearVuelo } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import {
  nacidoHaceAnios,
  ocuparCupos,
  viajeroValido,
} from './utilidades/reservas-prueba';

type Respuesta = request.Response;

describe('Reservas: concurrencia (e2e, PRU-7, BD-6)', () => {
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

  const cliente = async () =>
    crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) });

  const pedido = (codigo: number, clase = 'ECONOMICA') => ({
    codigo,
    clase,
    precioTiquete: '100000',
  });

  const confirmar = (token: string, cuerpo: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/api/reservas')
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo)
      .then((r) => r);

  /**
   * Bloquea la fila del vuelo, lanza las peticiones, espera a que todas estén
   * esperando el bloqueo y las suelta juntas (lección m3 de la 015).
   */
  async function cruzar(
    codigoVuelo: number,
    peticiones: (() => Promise<Respuesta>)[],
  ): Promise<Respuesta[]> {
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
      [codigoVuelo],
    );
    try {
      const lanzadas = peticiones.map((p) => p());
      await esperarBloqueados(ds, peticiones.length);
      await barrera.soltar();
      return await Promise.all(lanzadas);
    } finally {
      await barrera.soltar();
    }
  }

  const estados = (r: Respuesta[]) => r.map((x) => x.status).sort();
  const codigoDe = (r: Respuesta | undefined) =>
    (r?.body as CuerpoError | undefined)?.codigo;

  const contar = async (sql: string, parametros: unknown[] = []) => {
    const f: { n: string }[] = await ds.query(sql, parametros);
    return Number(f[0].n);
  };

  it('R3.7: dos clientes por los dos últimos cupos: un 201 y un 409 CUPO_INSUFICIENTE', async () => {
    const vuelo = await crearVuelo(ds);
    const relleno = await cliente();
    await ocuparCupos(ds, vuelo.codigo, Clase.ECONOMICA, 123, relleno.id);
    const a = await cliente();
    const b = await cliente();
    const cuerpo = () => ({
      vuelos: [pedido(vuelo.codigo)],
      viajeros: [viajeroValido(), viajeroValido()],
    });
    const r = await cruzar(vuelo.codigo, [
      () => confirmar(firmarToken(a.id), cuerpo()),
      () => confirmar(firmarToken(b.id), cuerpo()),
    ]);
    expect(estados(r)).toEqual([201, 409]);
    expect(codigoDe(r.find((x) => x.status === 409))).toBe('CUPO_INSUFICIENTE');
    expect(
      await contar(
        `SELECT count(*)::text AS n FROM tiquete t JOIN reserva r ON r.id_reserva = t.id_reserva
         WHERE r.codigo_vuelo = $1 AND t.clase = 'ECONOMICA'`,
        [vuelo.codigo],
      ),
    ).toBe(125);
    expect(
      await contar(
        `SELECT count(*)::text AS n FROM reserva WHERE codigo_vuelo = $1 AND estado = 'RESERVADA'`,
        [vuelo.codigo],
      ),
    ).toBe(1);
  }, 60_000);

  it('R3.7: el doble envío de la misma confirmación crea una sola reserva (409 REGLAS_VIAJEROS)', async () => {
    const vuelo = await crearVuelo(ds);
    const c = await cliente();
    const token = firmarToken(c.id);
    const cuerpo = {
      vuelos: [pedido(vuelo.codigo)],
      viajeros: [viajeroValido(), viajeroValido()],
    };
    const r = await cruzar(vuelo.codigo, [
      () => confirmar(token, cuerpo),
      () => confirmar(token, cuerpo),
    ]);
    expect(estados(r)).toEqual([201, 409]);
    expect(codigoDe(r.find((x) => x.status === 409))).toBe('REGLAS_VIAJEROS');
    expect(
      await contar(
        `SELECT count(*)::text AS n FROM reserva WHERE codigo_vuelo = $1`,
        [vuelo.codigo],
      ),
    ).toBe(1);
    expect(await contar(`SELECT count(*)::text AS n FROM tiquete`)).toBe(2);
  }, 60_000);

  it('J3 cruzado: el mismo cliente con dos envíos de 3 tiquetes y viajeros distintos: un 201 y un 409 LIMITE_TIQUETES', async () => {
    const vuelo = await crearVuelo(ds);
    const c = await cliente();
    const token = firmarToken(c.id);
    const cuerpo = () => ({
      vuelos: [pedido(vuelo.codigo)],
      viajeros: [viajeroValido(), viajeroValido(), viajeroValido()],
    });
    const r = await cruzar(vuelo.codigo, [
      () => confirmar(token, cuerpo()),
      () => confirmar(token, cuerpo()),
    ]);
    expect(estados(r)).toEqual([201, 409]);
    expect(codigoDe(r.find((x) => x.status === 409))).toBe('LIMITE_TIQUETES');
    expect(await contar(`SELECT count(*)::text AS n FROM tiquete`)).toBe(3);
  }, 60_000);

  it('dos ida y vuelta con los vuelos en orden contrario no se interbloquean (X16)', async () => {
    const ida = await crearVuelo(ds);
    const vuelta = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Pereira',
    });
    expect(ida.codigo).toBeLessThan(vuelta.codigo);
    const a = await cliente();
    const b = await cliente();
    const r = await cruzar(ida.codigo, [
      () =>
        confirmar(firmarToken(a.id), {
          vuelos: [pedido(ida.codigo), pedido(vuelta.codigo)],
          viajeros: [viajeroValido()],
        }),
      () =>
        confirmar(firmarToken(b.id), {
          vuelos: [pedido(vuelta.codigo), pedido(ida.codigo)],
          viajeros: [viajeroValido()],
        }),
    ]);
    expect(estados(r)).toEqual([201, 201]);
    expect(await contar(`SELECT count(*)::text AS n FROM reserva`)).toBe(4);
  }, 60_000);
});
