import { NestExpressApplication } from '@nestjs/platform-express';
import { DateTime } from 'luxon';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearCliente,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Fila {
  codigo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: {
    instante: string;
    fecha: string;
    hora: string;
    ciudad: string;
    zona: string;
  };
  estado: string;
  costoEconomica: number;
  costoPrimera: number;
  cupos: { PRIMERA: number; ECONOMICA: number } | null;
  promocion: number | null;
  tieneVentas: boolean;
  version: number;
}

interface Pagina {
  elementos: Fila[];
  total: number;
  pagina: number;
  tamano: number;
}

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const enDias = (d: number) => new Date(Date.now() + d * DIA_MS);

describe('Lista de vuelos del administrador (e2e, HU-9)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;

  const lista = (consulta: Record<string, string> = {}, token = tokenAdmin) =>
    request(app.getHttpServer())
      .get('/api/admin/vuelos')
      .query(consulta)
      .set('Authorization', `Bearer ${token}`);

  const codigos = (r: { body: unknown }) =>
    (r.body as Pagina).elementos.map((f) => f.codigo);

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
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  it('B4.1: con más de 10 vuelos trae 10 por página, por salida ascendente, con total y los campos de cada fila', async () => {
    const creados: number[] = [];
    for (let i = 12; i >= 1; i--) {
      // Se crean de la salida más lejana a la más cercana: el orden no es el de creación.
      creados.push((await crearVuelo(ds, { salida: enDias(i + 1) })).codigo);
    }
    const r1 = await lista().expect(200);
    const p1 = r1.body as Pagina;
    expect(p1).toMatchObject({ total: 12, pagina: 1, tamano: 10 });
    expect(p1.elementos).toHaveLength(10);
    expect(codigos(r1)).toEqual([...creados].reverse().slice(0, 10));
    expect(p1.elementos[0]).toMatchObject({
      origen: 'Pereira',
      destino: 'Bogotá',
      tipo: 'NACIONAL',
      estado: 'PROGRAMADO',
      costoEconomica: 100000,
      costoPrimera: 200000,
      cupos: { PRIMERA: 25, ECONOMICA: 125 },
      promocion: null,
    });
    expect(p1.elementos[0].salida).toMatchObject({
      ciudad: 'Pereira',
      zona: 'UTC-5',
    });
    expect(Object.keys(p1.elementos[0]).sort()).toEqual(
      [
        'codigo',
        'costoEconomica',
        'costoPrimera',
        'cupos',
        'destino',
        'estado',
        'origen',
        'promocion',
        'salida',
        'tieneVentas',
        'tipo',
        'version',
      ].sort(),
    );
    const r2 = await lista({ pagina: '2' }).expect(200);
    expect((r2.body as Pagina).elementos).toHaveLength(2);
    const r3 = await lista({ pagina: '3' }).expect(200);
    expect((r3.body as Pagina).elementos).toEqual([]);
    expect((r3.body as Pagina).total).toBe(12);
  });

  it('B4.2: los cupos descuentan las ventas (PAGADA y RESERVADA vigente) de DisponibilidadService', async () => {
    const vuelo = await crearVuelo(ds);
    const cliente = await crearCliente(ds);
    await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: cliente,
      estado: EstadoReserva.PAGADA,
      tiquetes: [
        { clase: Clase.PRIMERA },
        { clase: Clase.ECONOMICA },
        { clase: Clase.ECONOMICA },
      ],
    });
    await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: cliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: new Date(Date.now() + HORA_MS),
      tiquetes: [{ clase: Clase.PRIMERA }],
    });
    await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: cliente,
      estado: EstadoReserva.VENCIDA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const r = await lista().expect(200);
    expect((r.body as Pagina).elementos[0].cupos).toEqual({
      PRIMERA: 23,
      ECONOMICA: 123,
    });
  });

  it('B4.3: la promoción es la activa de mayor porcentaje; sin promoción o en un no PROGRAMADO, null', async () => {
    const a = await crearVuelo(ds, { salida: enDias(3) });
    const b = await crearVuelo(ds, { salida: enDias(4) });
    const cancelado = await crearVuelo(ds, {
      salida: enDias(5),
      estado: EstadoVuelo.CANCELADO,
    });
    for (const [codigo, porcentaje, activa] of [
      [a.codigo, 10, true],
      [a.codigo, 20, true],
      [a.codigo, 50, false],
      [b.codigo, 30, false],
      [cancelado.codigo, 40, true],
    ] as [number, number, boolean][]) {
      await ds.query(
        `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento, activa) VALUES ($1, $2, $3)`,
        [codigo, porcentaje, activa],
      );
    }
    const r = await lista().expect(200);
    const porCodigo = new Map(
      (r.body as Pagina).elementos.map((f) => [f.codigo, f]),
    );
    expect(porCodigo.get(a.codigo)?.promocion).toBe(20);
    expect(porCodigo.get(b.codigo)?.promocion).toBeNull();
    expect(porCodigo.get(cancelado.codigo)?.promocion).toBeNull();
    expect(porCodigo.get(cancelado.codigo)?.cupos).toBeNull();
  });

  it('HU-13 (criterio 7): un PROGRAMADO con salida pasada y la promoción marcada sale REALIZADO y sin promoción', async () => {
    const pasado = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA_MS),
    });
    await ds.query(
      `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento) VALUES ($1, 30)`,
      [pasado.codigo],
    );
    const r = await lista({ estado: 'REALIZADO' }).expect(200);
    const f = (r.body as Pagina).elementos.find(
      (e) => e.codigo === pasado.codigo,
    );
    expect(f).toMatchObject({ estado: 'REALIZADO', promocion: null });
  });

  it('B4.4: cada filtro y su combinación dejan solo los vuelos que cumplen', async () => {
    const pereiraBogota = await crearVuelo(ds, { salida: enDias(3) });
    const bogotaMedellin = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(4),
    });
    const medellinLondres = await crearVuelo(ds, {
      origen: 'Medellín',
      destino: 'Londres',
      salida: enDias(5),
    });
    const cancelado = await crearVuelo(ds, {
      salida: enDias(6),
      estado: EstadoVuelo.CANCELADO,
    });
    const idPereira = (await ciudadPorNombre(ds, 'Pereira')).id;
    const idBogota = (await ciudadPorNombre(ds, 'Bogotá')).id;
    const idLondres = (await ciudadPorNombre(ds, 'Londres')).id;

    expect(codigos(await lista({ tipo: 'INTERNACIONAL' }).expect(200))).toEqual(
      [medellinLondres.codigo],
    );
    expect(codigos(await lista({ tipo: 'NACIONAL' }).expect(200))).toEqual([
      pereiraBogota.codigo,
      bogotaMedellin.codigo,
      cancelado.codigo,
    ]);
    expect(codigos(await lista({ estado: 'CANCELADO' }).expect(200))).toEqual([
      cancelado.codigo,
    ]);
    expect(codigos(await lista({ estado: 'PROGRAMADO' }).expect(200))).toEqual([
      pereiraBogota.codigo,
      bogotaMedellin.codigo,
      medellinLondres.codigo,
    ]);
    expect(codigos(await lista({ idOrigen: idPereira }).expect(200))).toEqual([
      pereiraBogota.codigo,
      cancelado.codigo,
    ]);
    expect(codigos(await lista({ idDestino: idLondres }).expect(200))).toEqual([
      medellinLondres.codigo,
    ]);
    expect(
      codigos(
        await lista({
          tipo: 'NACIONAL',
          estado: 'PROGRAMADO',
          idOrigen: idPereira,
          idDestino: idBogota,
        }).expect(200),
      ),
    ).toEqual([pereiraBogota.codigo]);
    expect(
      codigos(
        await lista({ tipo: 'INTERNACIONAL', estado: 'CANCELADO' }).expect(200),
      ),
    ).toEqual([]);
  });

  it('B4.4: PROGRAMADO usa el estado efectivo: uno con salida pasada no aparece', async () => {
    await crearVuelo(ds, { salida: new Date(Date.now() - HORA_MS) });
    const futuro = await crearVuelo(ds, { salida: enDias(3) });
    expect(codigos(await lista({ estado: 'PROGRAMADO' }).expect(200))).toEqual([
      futuro.codigo,
    ]);
  });

  it('B4.5: el rango de fechas compara el día calendario en la hora del origen', async () => {
    // 23:30 en Nueva York dentro de 10 días: en UTC ya es el día siguiente.
    const dia = DateTime.now().setZone('America/New_York').plus({ days: 10 });
    const salida = DateTime.fromObject(
      { year: dia.year, month: dia.month, day: dia.day, hour: 23, minute: 30 },
      { zone: 'America/New_York' },
    ).toJSDate();
    const vuelo = await crearVuelo(ds, {
      origen: 'Nueva York',
      destino: 'Bogotá',
      salida,
    });
    const local = dia.toFormat('yyyy-MM-dd');
    const siguiente = dia.plus({ days: 1 }).toFormat('yyyy-MM-dd');
    const anterior = dia.minus({ days: 1 }).toFormat('yyyy-MM-dd');
    expect(
      codigos(
        await lista({ fechaDesde: local, fechaHasta: local }).expect(200),
      ),
    ).toEqual([vuelo.codigo]);
    expect(codigos(await lista({ fechaDesde: siguiente }).expect(200))).toEqual(
      [],
    );
    expect(codigos(await lista({ fechaHasta: anterior }).expect(200))).toEqual(
      [],
    );
    expect(
      codigos(
        await lista({ fechaDesde: anterior, fechaHasta: siguiente }).expect(
          200,
        ),
      ),
    ).toEqual([vuelo.codigo]);
  });

  it('una fecha final anterior a la inicial da 400', async () => {
    const r = await lista({
      fechaDesde: '2026-11-30',
      fechaHasta: '2026-11-01',
    }).expect(400);
    expect((r.body as CuerpoError).errores?.[0].campo).toBe('fechaHasta');
  });

  it('parámetros no válidos dan 400 con el formato único', async () => {
    for (const consulta of [
      { estado: 'X' },
      { tipo: 'X' },
      { idOrigen: 'x' },
      { pagina: '0' },
      { fechaDesde: '2026-02-30' },
      { otro: '1' },
    ]) {
      const r = await lista(consulta).expect(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
    }
  });

  it('filtra por código exacto y lo combina con tipo y estado', async () => {
    const nacional = await crearVuelo(ds, { salida: enDias(3) });
    const internacional = await crearVuelo(ds, {
      origen: 'Medellín',
      destino: 'Londres',
      salida: enDias(4),
    });
    const realizado = await crearVuelo(ds, {
      salida: enDias(-2),
      estado: EstadoVuelo.REALIZADO,
    });
    expect(
      codigos(await lista({ codigo: String(nacional.codigo) }).expect(200)),
    ).toEqual([nacional.codigo]);
    expect(
      codigos(
        await lista({
          codigo: String(nacional.codigo),
          tipo: 'NACIONAL',
          estado: 'PROGRAMADO',
        }).expect(200),
      ),
    ).toEqual([nacional.codigo]);
    expect(
      codigos(
        await lista({
          codigo: String(internacional.codigo),
          tipo: 'NACIONAL',
        }).expect(200),
      ),
    ).toEqual([]);
    // El realizado sigue oculto sin estado y aparece con estado=REALIZADO.
    expect(
      codigos(await lista({ codigo: String(realizado.codigo) }).expect(200)),
    ).toEqual([]);
    expect(
      codigos(
        await lista({
          codigo: String(realizado.codigo),
          estado: 'REALIZADO',
        }).expect(200),
      ),
    ).toEqual([realizado.codigo]);
  });

  it('un código no válido da 400 VALIDACION en codigo', async () => {
    for (const codigo of ['abc', '0', '1.5']) {
      const r = await lista({ codigo }).expect(400);
      const cuerpo = r.body as CuerpoError;
      expect(cuerpo.codigo).toBe('VALIDACION');
      expect(cuerpo.errores?.[0]).toMatchObject({
        campo: 'codigo',
        mensaje: 'El código del vuelo debe ser un número entero positivo.',
      });
    }
  });

  it('B4.6: sin filtros no aparecen REALIZADO (ni los PROGRAMADO con salida pasada) y sí los CANCELADO; al filtrar REALIZADO aparecen', async () => {
    const programado = await crearVuelo(ds, { salida: enDias(3) });
    const cancelado = await crearVuelo(ds, {
      salida: enDias(4),
      estado: EstadoVuelo.CANCELADO,
    });
    const realizado = await crearVuelo(ds, {
      salida: enDias(-2),
      estado: EstadoVuelo.REALIZADO,
    });
    const vencido = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA_MS),
    });
    expect(codigos(await lista().expect(200))).toEqual([
      programado.codigo,
      cancelado.codigo,
    ]);
    const r = await lista({ estado: 'REALIZADO' }).expect(200);
    expect(codigos(r)).toEqual([realizado.codigo, vencido.codigo]);
    for (const f of (r.body as Pagina).elementos) {
      expect(f.estado).toBe('REALIZADO');
      expect(f.cupos).toBeNull();
    }
  });

  it('un filtro sin resultados trae la lista vacía', async () => {
    await crearVuelo(ds);
    const r = await lista({ tipo: 'INTERNACIONAL' }).expect(200);
    expect(r.body).toEqual({ elementos: [], total: 0, pagina: 1, tamano: 10 });
  });

  it('tieneVentas y version por fila: coincide con tieneVentas() en cada estado de reserva', async () => {
    const disponibilidad = app.get(DisponibilidadService);
    const casos: [string, EstadoReserva, Date | undefined][] = [
      ['PAGADA', EstadoReserva.PAGADA, undefined],
      ['RESERVADA vigente', EstadoReserva.RESERVADA, enDias(1)],
      ['RESERVADA vencida', EstadoReserva.RESERVADA, enDias(-1)],
      ['EN_CARRITO', EstadoReserva.EN_CARRITO, undefined],
      ['CANCELADA', EstadoReserva.CANCELADA, undefined],
    ];
    const esperado = new Map<number, boolean>();
    const sin = await crearVuelo(ds, { salida: enDias(2) });
    esperado.set(sin.codigo, false);
    for (const [i, [, estado, venc]] of casos.entries()) {
      const v = await crearVuelo(ds, { salida: enDias(3 + i) });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: await crearCliente(ds),
        estado,
        fechaVencimiento: venc,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      esperado.set(v.codigo, await disponibilidad.tieneVentas(v.codigo));
    }
    await ds.query(`UPDATE vuelo SET version = 5 WHERE codigo_vuelo = $1`, [
      sin.codigo,
    ]);
    const r = await lista({ estado: 'PROGRAMADO' }).expect(200);
    const filas = (r.body as Pagina).elementos;
    expect(filas).toHaveLength(6);
    for (const f of filas) {
      expect([f.codigo, f.tieneVentas]).toEqual([
        f.codigo,
        esperado.get(f.codigo),
      ]);
    }
    expect(filas.filter((f) => f.tieneVentas)).toHaveLength(2);
    expect(filas.find((f) => f.codigo === sin.codigo)?.version).toBe(5);
    expect(
      filas
        .filter((f) => f.codigo !== sin.codigo)
        .every((f) => f.version === 1),
    ).toBe(true);
  });

  it('B4.8: sin token 401; cliente, root y administrador pendiente 403', async () => {
    await request(app.getHttpServer()).get('/api/admin/vuelos').expect(401);
    const cliente = await crearCuenta(ds);
    const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const pendiente = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      estado: EstadoUsuario.PENDIENTE_REGISTRO,
      datosPersonales: false,
    });
    for (const id of [cliente.id, root.id, pendiente.id]) {
      await lista({}, firmarToken(id)).expect(403);
    }
  });
});
