import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import {
  ahoraDeLaBase,
  comprobarVenta,
  documentosConTiquete,
  exigirAdulto,
  exigirMayorDeEdad,
  exigirSinRepetidos,
  insertarViajerosYTiquetes,
  precioDe,
  tiquetesPagados,
  tiquetesReservadosVigentes,
} from './operaciones-reserva';
import { FilaVueloReserva } from './vuelo-reserva';

/** Reglas compartidas con un `manager` simulado (ARQ-2): sin base de datos. */

const HORA = 3_600_000;

const VIAJERO = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: '1234567890',
  nombres: 'Ana',
  apellidos: 'Pérez',
  fechaNacimiento: '1990-05-20',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'ana@correo.co',
  nombreContacto: 'Luis',
  telefonoContacto: '3007654321',
} as never;

const fila = (cambios: Partial<FilaVueloReserva> = {}): FilaVueloReserva => ({
  codigo_vuelo: 1001,
  tipo: TipoVuelo.NACIONAL,
  estado: EstadoVuelo.PROGRAMADO,
  salida: new Date(Date.now() + 48 * HORA),
  llegada: new Date(Date.now() + 49 * HORA),
  duracion_minutos: 60,
  origen: 'Pereira',
  zona_origen: 'America/Bogota',
  destino: 'Bogotá',
  zona_destino: 'America/Bogota',
  promocion: null,
  costo_economica: '100000',
  costo_primera: '200000',
  precio_economica: '100000',
  precio_primera: '200000',
  ...cambios,
});

function managerCon(respuestas: (sql: string, params: unknown[]) => unknown) {
  const query = jest.fn((sql: string, params: unknown[] = []) =>
    Promise.resolve(respuestas(sql, params)),
  );
  return { manager: { query } as never, query };
}

function capturar(fn: () => void): ErrorApi {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorApi);
    return e as ErrorApi;
  }
  throw new Error('Debía lanzar un ErrorApi');
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  const error = (await promesa.catch((e: unknown) => e)) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return error;
}

describe('ahoraDeLaBase', () => {
  it('devuelve el now() de la base como Date', async () => {
    const { manager } = managerCon(() => [{ ahora: '2026-11-20T10:00:00Z' }]);
    expect((await ahoraDeLaBase(manager)).toISOString()).toBe(
      '2026-11-20T10:00:00.000Z',
    );
  });
});

describe('exigirMayorDeEdad', () => {
  const anio = new Date().getUTCFullYear();

  it('un menor recibe 403 MENOR_DE_EDAD con el mensaje de la ruta', async () => {
    const { manager } = managerCon(() => [
      { fecha_nacimiento: `${anio - 10}-06-01` },
    ]);
    const e = await errorDe(
      exigirMayorDeEdad(manager, 'c1', 'Mensaje propio.'),
    );
    expect(e.getStatus()).toBe(403);
    expect(e.codigo).toBe('MENOR_DE_EDAD');
    expect(e.message).toBe('Mensaje propio.');
  });

  it('un adulto pasa', async () => {
    const { manager } = managerCon(() => [{ fecha_nacimiento: '1990-05-20' }]);
    await expect(
      exigirMayorDeEdad(manager, 'c1', 'x'),
    ).resolves.toBeUndefined();
  });
});

describe('comprobarVenta', () => {
  const ahora = new Date();
  const disponibilidad = (economica: number) => ({
    cuposDisponibles: jest.fn(() =>
      Promise.resolve({ ECONOMICA: economica, PRIMERA: 10 }),
    ),
  });
  const { manager } = managerCon(() => []);

  it('devuelve la fila si está a la venta y hay cupos', async () => {
    const f = fila();
    const r = await comprobarVenta(
      manager,
      new Map([[1001, f]]),
      1001,
      Clase.ECONOMICA,
      2,
      ahora,
      disponibilidad(2),
    );
    expect(r).toBe(f);
  });

  it.each([
    ['vuelo inexistente', new Map<number, FilaVueloReserva>()],
    [
      'venta cerrada a 30 minutos',
      new Map([[1001, fila({ salida: new Date(Date.now() + 30 * 60_000) })]]),
    ],
    [
      'vuelo cancelado',
      new Map([[1001, fila({ estado: EstadoVuelo.CANCELADO })]]),
    ],
  ])('%s: VUELO_NO_DISPONIBLE sin consultar cupos', async (_d, filas) => {
    const disp = disponibilidad(10);
    const e = await errorDe(
      comprobarVenta(manager, filas, 1001, Clase.ECONOMICA, 1, ahora, disp),
    );
    expect(e.codigo).toBe('VUELO_NO_DISPONIBLE');
    expect(disp.cuposDisponibles).not.toHaveBeenCalled();
  });

  it('sin cupos en la clase: CUPO_INSUFICIENTE', async () => {
    const e = await errorDe(
      comprobarVenta(
        manager,
        new Map([[1001, fila()]]),
        1001,
        Clase.ECONOMICA,
        3,
        ahora,
        disponibilidad(2),
      ),
    );
    expect(e.codigo).toBe('CUPO_INSUFICIENTE');
    expect(e.message).toBe(
      'El vuelo 1001 ya no tiene 3 cupos en clase Económica.',
    );
  });
});

describe('conteos de J3', () => {
  it('tiquetesReservadosVigentes cuenta RESERVADA vigentes con parámetros', async () => {
    const { manager, query } = managerCon(() => [{ n: 3 }]);
    expect(await tiquetesReservadosVigentes(manager, 'c1', 1001)).toBe(3);
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain(`r.estado = 'RESERVADA'`);
    expect(sql).toContain('fecha_vencimiento > now()');
    expect(params).toEqual(['c1', 1001]);
  });

  it('tiquetesPagados cuenta solo PAGADA del cliente en ese vuelo', async () => {
    const { manager, query } = managerCon(() => [{ n: 4 }]);
    expect(await tiquetesPagados(manager, 'c1', 1056)).toBe(4);
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain(`r.estado = 'PAGADA'`);
    expect(sql).not.toContain('RESERVADA');
    expect(params).toEqual(['c1', 1056]);
  });
});

describe('documentosConTiquete (J4)', () => {
  it('agrupa por vuelo los índices cuyo documento ya tiene tiquete', async () => {
    const viajeros = [
      { tipoDocumento: 'CEDULA_CIUDADANIA', documento: '111' },
      { tipoDocumento: 'CEDULA_CIUDADANIA', documento: '222' },
    ] as never[];
    const { manager } = managerCon(() => [
      { codigo_vuelo: 1001, tipo: 'CEDULA_CIUDADANIA', documento: '222' },
    ]);
    const r = await documentosConTiquete(manager, [1001, 1002], viajeros);
    expect([...r.entries()]).toEqual([[1001, [1]]]);
  });

  it('sin coincidencias devuelve un mapa vacío', async () => {
    const { manager } = managerCon(() => []);
    expect((await documentosConTiquete(manager, [1], [VIAJERO])).size).toBe(0);
  });
});

describe('insertarViajerosYTiquetes (B2, B5)', () => {
  it('inserta un viajero y un tiquete por pasajero con el precio y el porcentaje', async () => {
    const { manager, query } = managerCon((sql) =>
      sql.includes('INSERT INTO viajero') ? [{ id_viajero: 'vj1' }] : [],
    );
    await insertarViajerosYTiquetes(
      manager,
      'r1',
      Clase.PRIMERA,
      '180000',
      10,
      [VIAJERO, { ...(VIAJERO as object), documento: '999' } as never],
    );
    const tiquetes = query.mock.calls.filter(([s]) =>
      s.includes('INSERT INTO tiquete'),
    );
    expect(tiquetes).toHaveLength(2);
    expect(tiquetes[0][1]).toEqual(['r1', 'vj1', 'PRIMERA', '180000', 10]);
  });
});

describe('exigirSinRepetidos y exigirAdulto', () => {
  it('marca el documento repetido con el prefijo de campo', () => {
    const e = capturar(() =>
      exigirSinRepetidos(
        [VIAJERO, { ...(VIAJERO as object) } as never],
        'items.1.viajeros',
      ),
    );
    expect(e.codigo).toBe('VALIDACION');
    expect(e.errores?.[0].campo).toBe('items.1.viajeros.1.documento');
  });

  it('sin repetidos no lanza', () => {
    expect(() => exigirSinRepetidos([VIAJERO])).not.toThrow();
  });

  it('sin adulto lanza REGLAS_VIAJEROS en el campo base', () => {
    const anio = new Date().getUTCFullYear();
    const menor = {
      ...(VIAJERO as object),
      fechaNacimiento: `${anio - 5}-01-01`,
    } as never;
    const e = capturar(() => exigirAdulto([menor], 'items.0.viajeros'));
    expect(e.codigo).toBe('REGLAS_VIAJEROS');
    expect(e.errores?.[0].campo).toBe('items.0.viajeros');
  });

  it('con un adulto no lanza', () => {
    expect(() => exigirAdulto([VIAJERO])).not.toThrow();
  });
});

describe('precioDe', () => {
  it('elige el precio de la clase', () => {
    expect(precioDe(fila(), Clase.ECONOMICA)).toBe('100000');
    expect(precioDe(fila(), Clase.PRIMERA)).toBe('200000');
  });
});
