import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearTarjeta } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Cuerpo {
  id: string;
  saldo: string;
  titular: string;
  codigo: string;
  menorDeEdad: boolean;
  tarjetas: {
    id: string;
    ultimos4: string;
    vencida: boolean;
    vencimiento: string;
  }[];
  errores: { campo: string; mensaje: string }[];
}
const cuerpo = (r: { body: unknown }) => r.body as Cuerpo;

const HOY = hoyEnColombia();
const ANIO = Number(HOY.slice(0, 4));
const MES = Number(HOY.slice(5, 7));
const NUMERO = '4539148803430001';

function hacerNacer(anosAtras: number, diasExtra = 0): string {
  const [a, m, d] = HOY.split('-').map(Number);
  const f = new Date(Date.UTC(a - anosAtras, m - 1, d + diasExtra));
  return f.toISOString().slice(0, 10);
}

const valida = (extra: Record<string, unknown> = {}) => ({
  tipo: 'CREDITO',
  numero: NUMERO,
  mesVencimiento: 12,
  anioVencimiento: ANIO + 2,
  titular: 'Camila Rojas',
  ...extra,
});

describe('Billetera: registrar tarjeta (e2e, HU-20)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let cliente: { id: string };
  let token: string;

  const registrar = (cuerpo: Record<string, unknown>, t = token) =>
    request(app.getHttpServer())
      .post('/api/billetera/tarjetas')
      .set('Authorization', `Bearer ${t}`)
      .send(cuerpo);

  const consultar = (t = token) =>
    request(app.getHttpServer())
      .get('/api/billetera')
      .set('Authorization', `Bearer ${t}`);

  const contar = async (id = cliente.id) => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM tarjeta_simulada WHERE id_cliente = $1`,
      [id],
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
  });

  it('A20.1: registra sin saldo inicial: saldo 0, sin movimientos, fin de mes y solo 4 dígitos', async () => {
    const r = await registrar(
      valida({ mesVencimiento: 2, anioVencimiento: ANIO + 1 }),
    );
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: expect.any(String) as unknown,
      tipo: 'CREDITO',
      ultimos4: '0001',
      titular: 'Camila Rojas',
      vencimiento: `${ANIO + 1}-02`,
      vencida: false,
      saldo: '0',
    });
    expect(JSON.stringify(r.body)).not.toContain(NUMERO);
    const t: { fecha_vencimiento: string; saldo: string }[] = await ds.query(
      `SELECT fecha_vencimiento::text, trunc(saldo)::text AS saldo
       FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [cuerpo(r).id],
    );
    expect(t[0].fecha_vencimiento).toMatch(/^\d{4}-02-(28|29)$/);
    expect(t[0].saldo).toBe('0');
    const m: unknown[] = await ds.query(
      `SELECT 1 FROM movimiento_financiero WHERE id_tarjeta = $1`,
      [cuerpo(r).id],
    );
    expect(m).toHaveLength(0);
  });

  it('A20.2: con saldo inicial crea un único movimiento RECARGA encadenado', async () => {
    const r = await registrar(valida({ saldoInicial: 200000 }));
    expect(r.status).toBe(201);
    expect(cuerpo(r).saldo).toBe('200000');
    const m: { tipo: string; monto: string; saldo_posterior: string }[] =
      await ds.query(
        `SELECT tipo, trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
         FROM movimiento_financiero WHERE id_tarjeta = $1`,
        [cuerpo(r).id],
      );
    expect(m).toEqual([
      { tipo: 'RECARGA', monto: '200000', saldo_posterior: '200000' },
    ]);
    const t: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [cuerpo(r).id],
    );
    expect(t[0].saldo).toBe('200000');
  });

  describe('A20.3: datos inválidos dan 400 en su campo y no guardan nada', () => {
    const casos: [string, Record<string, unknown>, string][] = [
      ['número corto', { numero: '453914880343' }, 'numero'],
      ['número con letras', { numero: '45391488034300ab' }, 'numero'],
      ['número con espacios', { numero: '4539 1488 0343 0001' }, 'numero'],
      ['tipo inválido', { tipo: 'PREPAGO' }, 'tipo'],
      ['titular con números', { titular: 'Camila 123' }, 'titular'],
      ['titular de un carácter', { titular: 'A' }, 'titular'],
      ['titular de 61', { titular: 'A'.repeat(61) }, 'titular'],
      ['mes 13', { mesVencimiento: 13 }, 'mesVencimiento'],
      [
        'vencimiento pasado',
        { mesVencimiento: 12, anioVencimiento: ANIO - 1 },
        'vencimiento',
      ],
      [
        'año después del tope',
        { mesVencimiento: 1, anioVencimiento: ANIO + 21 },
        'vencimiento',
      ],
      ['saldo 5.000', { saldoInicial: 5000 }, 'saldoInicial'],
      ['saldo 50.000.001', { saldoInicial: 50000001 }, 'saldoInicial'],
      ['saldo decimal', { saldoInicial: 10000.5 }, 'saldoInicial'],
    ];
    it.each(casos)('%s', async (_n, extra, campo) => {
      const r = await registrar(valida(extra));
      expect(r.status).toBe(400);
      const cuerpo = r.body as CuerpoError;
      expect(cuerpo.codigo).toBe('VALIDACION');
      expect(cuerpo.errores?.map((e) => e.campo)).toContain(campo);
      expect(await contar()).toBe(0);
    });

    it('mensajes del vencimiento', async () => {
      const pasado = await registrar(valida({ anioVencimiento: ANIO - 1 }));
      expect(cuerpo(pasado).errores).toEqual([
        {
          campo: 'vencimiento',
          mensaje:
            'La tarjeta ya está vencida. Elige un mes y un año que no hayan pasado.',
        },
      ]);
      const lejos = await registrar(
        valida({ mesVencimiento: 1, anioVencimiento: ANIO + 21 }),
      );
      expect(cuerpo(lejos).errores[0].mensaje).toBe(
        `Elige un año hasta ${ANIO + 20}.`,
      );
    });

    it('acepta el mes actual, diciembre del año + 20, saldo 0 y bordes del saldo', async () => {
      expect(
        (
          await registrar(
            valida({
              numero: '4000000000000001',
              mesVencimiento: MES,
              anioVencimiento: ANIO,
            }),
          )
        ).status,
      ).toBe(201);
      expect(
        (
          await registrar(
            valida({
              numero: '4000000000000002',
              mesVencimiento: 12,
              anioVencimiento: ANIO + 20,
              saldoInicial: 0,
            }),
          )
        ).status,
      ).toBe(201);
      expect(
        (
          await registrar(
            valida({ numero: '4000000000000003', saldoInicial: 10000 }),
          )
        ).status,
      ).toBe(201);
      expect(
        (
          await registrar(
            valida({ numero: '4000000000000004', saldoInicial: 50000000 }),
          )
        ).status,
      ).toBe(201);
    });

    it('el titular se recorta', async () => {
      const r = await registrar(valida({ titular: '  Camila Rojas  ' }));
      expect(r.status).toBe(201);
      expect(cuerpo(r).titular).toBe('Camila Rojas');
    });
  });

  it('A20.4: el mismo número del mismo cliente (vigente o vencido) da 409; otro cliente sí puede', async () => {
    expect((await registrar(valida())).status).toBe(201);
    const repetida = await registrar(valida());
    expect(repetida.status).toBe(409);
    expect(repetida.body).toMatchObject({
      codigo: 'TARJETA_REPETIDA',
      mensaje: 'Ya registraste una tarjeta con ese número.',
    });
    expect(await contar()).toBe(1);

    // Vencida del mismo cliente: también cuenta.
    await ds.query(
      `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31' WHERE id_cliente = $1`,
      [cliente.id],
    );
    expect((await registrar(valida())).status).toBe(409);

    const otro = await crearCuenta(ds);
    const r = await registrar(valida(), firmarToken(otro.id));
    expect(r.status).toBe(201);
  });

  it('A20.5: con 5 vigentes da 409; con una vencida entre las 5 se acepta', async () => {
    for (let i = 0; i < 5; i++) {
      await crearTarjeta(ds, cliente.id);
    }
    const lleno = await registrar(valida());
    expect(lleno.status).toBe(409);
    expect(lleno.body).toMatchObject({
      codigo: 'LIMITE_TARJETAS',
      mensaje: 'Ya tienes 5 tarjetas vigentes.',
    });
    expect(await contar()).toBe(5);

    await ds.query(
      `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31'
       WHERE id_tarjeta = (SELECT id_tarjeta FROM tarjeta_simulada WHERE id_cliente = $1 LIMIT 1)`,
      [cliente.id],
    );
    expect((await registrar(valida())).status).toBe(201);
    expect(await contar()).toBe(6);
  });

  describe('A20.7: menor de edad', () => {
    it('GET responde normal con menorDeEdad y el registro da 403 sin guardar', async () => {
      const menor = await crearCuenta(ds, {
        fechaNacimiento: hacerNacer(18, 1),
      });
      const t = firmarToken(menor.id);
      const lectura = await consultar(t);
      expect(lectura.status).toBe(200);
      expect(lectura.body).toEqual({ menorDeEdad: true, tarjetas: [] });

      const r = await registrar(valida(), t);
      expect(r.status).toBe(403);
      expect(r.body).toMatchObject({
        codigo: 'MENOR_DE_EDAD',
        mensaje:
          'Debes ser mayor de edad para registrar tarjetas y recargar saldo.',
      });
      expect(await contar(menor.id)).toBe(0);
    });

    it('el día que cumple 18 sí registra', async () => {
      const mayor = await crearCuenta(ds, { fechaNacimiento: hacerNacer(18) });
      const t = firmarToken(mayor.id);
      expect(cuerpo(await consultar(t)).menorDeEdad).toBe(false);
      expect((await registrar(valida(), t)).status).toBe(201);
    });
  });

  describe('A20.8: acceso', () => {
    it('administrador y root reciben 403; sin sesión, 401', async () => {
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      for (const t of [firmarToken(admin.id), firmarToken(root.id)]) {
        expect((await consultar(t)).status).toBe(403);
        const r = await registrar(valida(), t);
        expect(r.status).toBe(403);
        expect(cuerpo(r).codigo).toBe('PROHIBIDO');
      }
      expect(
        (await request(app.getHttpServer()).get('/api/billetera')).status,
      ).toBe(401);
      expect(
        (
          await request(app.getHttpServer())
            .post('/api/billetera/tarjetas')
            .send(valida())
        ).status,
      ).toBe(401);
    });

    it('un campo no declarado se rechaza', async () => {
      expect((await registrar(valida({ cvv: '123' }))).status).toBe(400);
    });
  });

  it('A22.1: la lista va con vigentes primero por vencimiento, desempate por id, vencidas al final, sin número completo', async () => {
    const lejana = await crearTarjeta(ds, cliente.id, 0, {
      fechaVencimiento: '2040-12-31',
    });
    const cercanaA = await crearTarjeta(ds, cliente.id, 0, {
      fechaVencimiento: '2036-06-30',
    });
    const cercanaB = await crearTarjeta(ds, cliente.id, 0, {
      fechaVencimiento: '2036-06-30',
    });
    const vencida = await crearTarjeta(ds, cliente.id, 0, {
      fechaVencimiento: '2020-01-31',
    });
    const r = await consultar();
    expect(r.status).toBe(200);
    const ids = (cuerpo(r).tarjetas as { id: string }[]).map((t) => t.id);
    const [primera, segunda] = [cercanaA, cercanaB].sort();
    expect(ids).toEqual([primera, segunda, lejana, vencida]);
    const t = cuerpo(r).tarjetas as {
      vencida: boolean;
      ultimos4: string;
      vencimiento: string;
    }[];
    expect(t.map((x) => x.vencida)).toEqual([false, false, false, true]);
    expect(t[3].vencimiento).toBe('2020-01');
    expect(JSON.stringify(r.body)).not.toMatch(/\d{16}/);
    expect(cuerpo(r).menorDeEdad).toBe(false);
  });

  it('un cliente solo ve sus tarjetas', async () => {
    const otro = await crearCuenta(ds);
    await crearTarjeta(ds, otro.id);
    expect(cuerpo(await consultar()).tarjetas).toEqual([]);
  });
});
