import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { DisponibilidadService } from './disponibilidad.service';
import { porcentajeVigenteSql } from './dominio/precio';
import { ListaVuelosService } from './lista-vuelos.service';

const real = new DisponibilidadService(null as never);

function crear(filas: Record<string, unknown>[] = [], total = filas.length) {
  const query = jest
    .fn()
    .mockResolvedValueOnce([{ n: String(total) }])
    .mockResolvedValueOnce(filas);
  const cuposDeVuelos = jest
    .fn()
    .mockResolvedValue(new Map([[1001, { PRIMERA: 20, ECONOMICA: 100 }]]));
  const servicio = new ListaVuelosService(
    { query } as unknown as DataSource,
    {
      cuposDeVuelos,
      hayVentas: (c: never, t: never) => real.hayVentas(c, t),
    } as unknown as DisponibilidadService,
  );
  return { servicio, query, cuposDeVuelos };
}

const fila = (extra: Record<string, unknown> = {}) => ({
  codigo_vuelo: 1001,
  origen: 'Pereira',
  destino: 'Bogotá',
  tipo: 'NACIONAL',
  salida: new Date('2026-11-18T11:40:00Z'),
  zona_horaria: 'America/Bogota',
  estado: EstadoVuelo.PROGRAMADO,
  costo_economica: '250000.00',
  costo_primera: '600000.00',
  promocion: 20,
  version: 3,
  ...extra,
});

describe('ListaVuelosService', () => {
  it('arma la fila con hora del origen, costos numéricos, cupos y promoción', async () => {
    const { servicio } = crear([fila()], 26);
    const r = await servicio.listar({ pagina: 3 });
    expect(r).toMatchObject({ total: 26, pagina: 3, tamano: 10 });
    expect(r.elementos[0]).toEqual({
      codigo: 1001,
      origen: 'Pereira',
      destino: 'Bogotá',
      tipo: 'NACIONAL',
      salida: {
        instante: '2026-11-18T11:40:00.000Z',
        fecha: '18/11/2026',
        hora: '06:40',
        ciudad: 'Pereira',
        zona: 'UTC-5',
      },
      estado: 'PROGRAMADO',
      costoEconomica: 250000,
      costoPrimera: 600000,
      cupos: { PRIMERA: 20, ECONOMICA: 100 },
      promocion: 20,
      tieneVentas: true,
      version: 3,
    });
  });

  it('HU-13: el porcentaje sale del fragmento único de precio.ts, sin subconsulta propia', async () => {
    const { servicio, query } = crear([fila()]);
    await servicio.listar({});
    const sql = (query.mock.calls[1] as [string])[0];
    expect(sql).toContain(`${porcentajeVigenteSql('v')} AS promocion`);
    expect(sql).not.toContain('LATERAL');
  });

  it('tieneVentas sigue a los cupos y es falso si no está PROGRAMADO', async () => {
    const { servicio } = crear([
      fila(),
      fila({ codigo_vuelo: 1002, estado: EstadoVuelo.CANCELADO }),
    ]);
    const r = await servicio.listar({});
    // Nacional con 20 de 25 cupos en primera: hay ventas.
    expect(r.elementos.map((e) => e.tieneVentas)).toEqual([true, false]);
  });

  it('B4.2: pide los cupos de los PROGRAMADO de la página en una sola consulta', async () => {
    const { servicio, cuposDeVuelos } = crear([
      fila(),
      fila({ codigo_vuelo: 1002 }),
      fila({ codigo_vuelo: 1003, estado: EstadoVuelo.CANCELADO }),
    ]);
    await servicio.listar({});
    expect(cuposDeVuelos).toHaveBeenCalledTimes(1);
    expect(cuposDeVuelos).toHaveBeenCalledWith([1001, 1002]);
  });

  it('B4.3: sin cupos ni promoción si el vuelo no está PROGRAMADO', async () => {
    const { servicio } = crear([fila({ estado: EstadoVuelo.CANCELADO })]);
    const r = await servicio.listar({});
    expect(r.elementos[0]).toMatchObject({
      estado: 'CANCELADO',
      cupos: null,
      promocion: null,
    });
  });

  it('parametriza los filtros y no los escribe en el SQL', async () => {
    const { servicio, query } = crear();
    await servicio.listar({
      tipo: 'NACIONAL' as never,
      idOrigen: '11111111-1111-1111-1111-111111111111',
      fechaDesde: '2026-11-01',
      fechaHasta: '2026-11-30',
    });
    const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).not.toContain('2026-11-01');
    expect(sql).not.toContain('11111111');
    expect(parametros).toEqual([
      'NACIONAL',
      '11111111-1111-1111-1111-111111111111',
      '2026-11-01',
      '2026-11-30',
      0,
    ]);
  });

  it('el código del vuelo es una condición parametrizada', async () => {
    const { servicio, query } = crear();
    await servicio.listar({ codigo: 1234 });
    const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).toContain('v.codigo_vuelo = $1');
    expect(sql).not.toContain('1234');
    expect(parametros).toEqual([1234, 0]);
  });

  it('una fecha final anterior a la inicial es error de fechaHasta', async () => {
    const { servicio } = crear();
    const error = await servicio
      .listar({ fechaDesde: '2026-11-30', fechaHasta: '2026-11-01' })
      .catch((e: ErrorApi) => e);
    expect((error as ErrorApi).estadoHttp).toBe(400);
    expect((error as ErrorApi).errores?.[0].campo).toBe('fechaHasta');
  });
});
