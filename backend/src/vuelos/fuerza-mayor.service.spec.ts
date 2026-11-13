import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { CorreoService } from '../correo/correo.service';
import { NoticiasService } from '../noticias/noticias.service';
import { DisponibilidadService } from './disponibilidad.service';
import { ConfirmarFuerzaMayorDto } from './dto/fuerza-mayor.dto';
import { FuerzaMayorService } from './fuerza-mayor.service';

const AHORA = new Date('2026-06-01T17:00:00Z');
const FUTURA = new Date('2026-06-10T15:00:00Z');

function crear(
  opciones: {
    vuelo?: Partial<{ estado: EstadoVuelo; salida: Date; version: number }>;
    ventas?: boolean;
    sinVuelo?: boolean;
  } = {},
) {
  const query = jest.fn((sql: string) => {
    if (sql.includes('FROM vuelo v')) {
      return Promise.resolve([
        {
          codigo_vuelo: 1011,
          tipo: TipoVuelo.NACIONAL,
          estado: EstadoVuelo.PROGRAMADO,
          salida: FUTURA,
          version: 3,
          id_origen: 'o',
          origen: 'Bogotá',
          zona_origen: 'America/Bogota',
          id_destino: 'd',
          destino: 'Medellín',
          ...opciones.vuelo,
        },
      ]);
    }
    return Promise.resolve([]);
  });
  const manager = { query };
  const dataSource = {
    transaction: jest.fn((...args: unknown[]) =>
      (args[args.length - 1] as (m: unknown) => Promise<unknown>)(manager),
    ),
  };
  const vueloBloqueado = () => ({
    codigoVuelo: 1011,
    tipo: TipoVuelo.NACIONAL,
    estado: EstadoVuelo.PROGRAMADO,
    salida: FUTURA,
    version: 3,
    ...opciones.vuelo,
  });
  const disponibilidad = {
    bloquearVuelos: jest.fn((_m: unknown, codigos: number[]) =>
      Promise.resolve(
        opciones.sinVuelo
          ? []
          : codigos.map((c) => ({ ...vueloBloqueado(), codigoVuelo: c })),
      ),
    ),
    tieneVentas: jest.fn(() => Promise.resolve(opciones.ventas ?? true)),
    resumenVentas: jest.fn(() =>
      Promise.resolve({ tiquetesPagados: 0, reservasSinPagar: 0 }),
    ),
  };
  const noticias = {
    publicarCancelacion: jest.fn(() => Promise.resolve()),
  };
  const correo = { enviar: jest.fn() };
  const servicio = new FuerzaMayorService(
    dataSource as unknown as DataSource,
    disponibilidad as unknown as DisponibilidadService,
    noticias as unknown as NoticiasService,
    correo as unknown as CorreoService,
  );
  return { servicio, query, disponibilidad, noticias, correo, dataSource };
}

const dto = (extra: Partial<ConfirmarFuerzaMayorDto> = {}) => ({
  version: 3,
  motivo: 'Tormenta en la ruta',
  resoluciones: [],
  ...extra,
});

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}

describe('FuerzaMayorService (orden de las comprobaciones, V7, V9)', () => {
  it('versión distinta: 409 VUELO_MODIFICADO antes de mirar nada más, sin escribir ni enviar correos', async () => {
    const { servicio, query, correo, noticias, disponibilidad } = crear();
    const e = await errorDe(
      servicio.confirmar(1011, dto({ version: 2 }), AHORA),
    );
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('VUELO_MODIFICADO');
    expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(noticias.publicarCancelacion).not.toHaveBeenCalled();
  });

  it('vuelo ya no PROGRAMADO (también con la salida pasada): 409 VUELO_NO_EDITABLE antes de las ventas', async () => {
    for (const vuelo of [
      { estado: EstadoVuelo.CANCELADO },
      { estado: EstadoVuelo.REALIZADO },
      { salida: new Date('2026-05-30T00:00:00Z') },
    ]) {
      const { servicio, disponibilidad } = crear({ vuelo });
      const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
      expect(e.codigo).toBe('VUELO_NO_EDITABLE');
      expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
    }
  });

  it('bloquea el vuelo y los vuelos nuevos juntos, sin repetir y en orden ascendente (V9)', async () => {
    const { servicio, disponibilidad } = crear({ vuelo: { version: 9 } });
    await errorDe(
      servicio.confirmar(
        1011,
        dto({
          resoluciones: [
            { idTiquete: 'a', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1050 },
            { idTiquete: 'b', tipo: 'REUBICAR', codigoVueloNuevo: 1002 },
            { idTiquete: 'c', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1050 },
            { idTiquete: 'd', tipo: 'REINTEGRAR', codigoVueloNuevo: 1900 },
          ] as ConfirmarFuerzaMayorDto['resoluciones'],
        }),
        AHORA,
      ),
    );
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledTimes(1);
    expect(disponibilidad.bloquearVuelos.mock.calls[0][1]).toEqual([
      1002, 1011, 1050,
    ]);
  });

  it('el vuelo que se cancela no existe: 404 sin comprobar nada más', async () => {
    const { servicio, disponibilidad } = crear({ sinVuelo: true });
    const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
    expect(e.estadoHttp).toBe(404);
    expect(e.codigo).toBe('NO_ENCONTRADO');
    expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
  });

  it('sin ventas: 409 VUELO_SIN_VENTAS con la sugerencia, sin escribir', async () => {
    const { servicio, query, correo } = crear({ ventas: false });
    const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
    expect(e.codigo).toBe('VUELO_SIN_VENTAS');
    expect(e.message).toBe(
      'Este vuelo no tiene ventas ni reservas vigentes. Usa «Cancelar vuelo».',
    );
    expect(
      query.mock.calls.some(([sql]) => /UPDATE|INSERT/.test(String(sql))),
    ).toBe(false);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('obtener: rechaza un vuelo no editable y uno sin ventas antes de cargar reservas', async () => {
    const a = crear({ vuelo: { estado: EstadoVuelo.CANCELADO } });
    expect((await errorDe(a.servicio.obtener(1011, AHORA))).codigo).toBe(
      'VUELO_NO_EDITABLE',
    );
    const b = crear({ ventas: false });
    expect((await errorDe(b.servicio.obtener(1011, AHORA))).codigo).toBe(
      'VUELO_SIN_VENTAS',
    );
    expect(
      b.query.mock.calls.some(([sql]) =>
        String(sql).includes('FROM reserva r'),
      ),
    ).toBe(false);
  });

  it('obtener lee con una vista consistente (REPEATABLE READ)', async () => {
    const { servicio, dataSource } = crear({ ventas: false });
    await errorDe(servicio.obtener(1011, AHORA));
    expect(dataSource.transaction.mock.calls[0][0]).toBe('REPEATABLE READ');
  });
});
