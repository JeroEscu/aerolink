import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { CancelacionVueloService } from './cancelacion-vuelo.service';
import { DisponibilidadService } from './disponibilidad.service';

const AHORA = new Date('2026-06-01T17:00:00Z');

function crear(
  vuelo: Partial<{ estado: EstadoVuelo; salida: Date; version: number }> = {},
  ventas = false,
  promociones = 2,
) {
  const query = jest.fn((sql: string) =>
    Promise.resolve(
      sql.includes('UPDATE promocion')
        ? // Forma real de pg con TypeORM: [filas, cantidad].
          [
            Array.from({ length: promociones }, () => ({ id_promocion: 'x' })),
            promociones,
          ]
        : [],
    ),
  );
  const manager = { query };
  const dataSource = {
    transaction: jest.fn((fn: (m: unknown) => Promise<unknown>) => fn(manager)),
  };
  const disponibilidad = {
    bloquearVuelo: jest.fn(() =>
      Promise.resolve({
        codigoVuelo: 1011,
        tipo: TipoVuelo.NACIONAL,
        estado: EstadoVuelo.PROGRAMADO,
        salida: new Date('2026-06-10T15:00:00Z'),
        version: 3,
        ...vuelo,
      }),
    ),
    tieneVentas: jest.fn(() => Promise.resolve(ventas)),
    resumenVentas: jest.fn(() =>
      Promise.resolve({
        tiquetesPagados: 4,
        reservasSinPagar: 1,
        reservasPagadas: 2,
        sinVentana: false,
      }),
    ),
  };
  const servicio = new CancelacionVueloService(
    dataSource as unknown as DataSource,
    disponibilidad as unknown as DisponibilidadService,
  );
  return { servicio, query, disponibilidad };
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}

describe('CancelacionVueloService', () => {
  it('cancela, sube la versión y desactiva las promociones activas', async () => {
    const { servicio, query } = crear();
    const r = await servicio.cancelar(1011, 3, AHORA);
    expect(r).toEqual({
      codigo: 1011,
      estado: 'CANCELADO',
      version: 4,
      promocionesDesactivadas: 2,
    });
    const sql = query.mock.calls.map(([s]) => s).join('\n');
    expect(sql).toContain('UPDATE vuelo SET estado');
    expect(sql).toContain('UPDATE promocion SET activa = false');
    expect(sql).not.toContain('noticia');
  });

  it('versión distinta es VUELO_MODIFICADO, antes que cualquier otra comprobación', async () => {
    const { servicio, disponibilidad, query } = crear(
      { estado: EstadoVuelo.CANCELADO },
      true,
    );
    const e = await errorDe(servicio.cancelar(1011, 2, AHORA));
    expect(e.codigo).toBe('VUELO_MODIFICADO');
    expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it('un vuelo no PROGRAMADO o con salida pasada es VUELO_NO_EDITABLE antes de mirar ventas', async () => {
    for (const vuelo of [
      { estado: EstadoVuelo.CANCELADO },
      { estado: EstadoVuelo.REALIZADO },
      { salida: new Date('2026-05-01T00:00:00Z') },
    ]) {
      const { servicio, disponibilidad } = crear(vuelo, true);
      const e = await errorDe(servicio.cancelar(1011, 3, AHORA));
      expect(e.estadoHttp).toBe(409);
      expect(e.codigo).toBe('VUELO_NO_EDITABLE');
      expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
    }
  });

  it('con ventas es VUELO_CON_VENTAS y sugiere la fuerza mayor, sin escribir', async () => {
    const { servicio, query } = crear({}, true);
    const e = await errorDe(servicio.cancelar(1011, 3, AHORA));
    expect(e.codigo).toBe('VUELO_CON_VENTAS');
    expect(e.message).toContain('Cancelar por fuerza mayor');
    expect(query).not.toHaveBeenCalled();
  });

  it('comprueba las ventas con el manager de la transacción', async () => {
    const { servicio, disponibilidad, query } = crear();
    await servicio.cancelar(1011, 3, AHORA);
    expect(disponibilidad.tieneVentas).toHaveBeenCalledWith(
      1011,
      expect.objectContaining({ query }),
    );
  });

  it('ventas delega en resumenVentas', async () => {
    const { servicio } = crear();
    expect(await servicio.ventas(1011)).toEqual({
      tiquetesPagados: 4,
      reservasSinPagar: 1,
      reservasPagadas: 2,
      sinVentana: false,
    });
  });
});
