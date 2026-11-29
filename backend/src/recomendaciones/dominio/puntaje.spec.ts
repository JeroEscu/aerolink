import {
  CandidatoVuelo,
  claveRuta,
  esNueva,
  ExclusionesCliente,
  HistorialCliente,
  periodoCumplido,
  puntuar,
  tieneHistorial,
} from './puntaje';

const mapa = (entradas: Record<string, number> = {}) =>
  new Map(Object.entries(entradas));

const historial = (
  parcial: Partial<HistorialCliente> = {},
): HistorialCliente => ({
  comprasPorDestino: mapa(),
  comprasPorOrigen: mapa(),
  busquedasPorDestino: mapa(),
  busquedasPorOrigen: mapa(),
  ...parcial,
});

const SIN_EXCLUSIONES: ExclusionesCliente = {
  codigosVueloExcluidos: new Set(),
  rutasExcluidas: new Set(),
};

const hora = (h: number) => new Date(Date.UTC(2030, 0, 1, h));

const vuelo = (
  codigo: number,
  origen: string,
  destino: string,
  extra: Partial<CandidatoVuelo> = {},
): CandidatoVuelo => ({
  codigo,
  idCiudadOrigen: origen,
  idCiudadDestino: destino,
  salida: hora(codigo),
  tienePromocion: false,
  ...extra,
});

describe('puntuar (RC1, P1a)', () => {
  const casos: {
    nombre: string;
    historial: HistorialCliente;
    candidato: CandidatoVuelo;
    esperado: number | null;
  }[] = [
    {
      nombre: '3 por una compra con su destino',
      historial: historial({ comprasPorDestino: mapa({ CTG: 1 }) }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: 3,
    },
    {
      nombre: '3 por cada compra con su destino',
      historial: historial({ comprasPorDestino: mapa({ CTG: 2 }) }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: 6,
    },
    {
      nombre: '2 por una compra con su origen',
      historial: historial({ comprasPorOrigen: mapa({ PEI: 1 }) }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: 2,
    },
    {
      nombre: '1 por una búsqueda con su destino',
      historial: historial({ busquedasPorDestino: mapa({ CTG: 1 }) }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: 1,
    },
    {
      nombre: '1 por cada búsqueda con su origen',
      historial: historial({ busquedasPorOrigen: mapa({ PEI: 2 }) }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: 2,
    },
    {
      nombre: 'suma compras y búsquedas de origen y destino',
      historial: historial({
        comprasPorDestino: mapa({ CTG: 1 }),
        comprasPorOrigen: mapa({ PEI: 1 }),
        busquedasPorDestino: mapa({ CTG: 1 }),
        busquedasPorOrigen: mapa({ PEI: 2 }),
      }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: 3 + 2 + 1 + 2,
    },
    {
      nombre: 'la promoción suma 1 si ya hay puntaje (P1a)',
      historial: historial({ busquedasPorOrigen: mapa({ PEI: 2 }) }),
      candidato: vuelo(1, 'PEI', 'CTG', { tienePromocion: true }),
      esperado: 3,
    },
    {
      nombre: 'la promoción sola no basta: puntaje 0 se descarta (P1a)',
      historial: historial({ comprasPorDestino: mapa({ BOG: 3 }) }),
      candidato: vuelo(1, 'PEI', 'CTG', { tienePromocion: true }),
      esperado: null,
    },
    {
      nombre: 'sin relación con el historial se descarta',
      historial: historial({ comprasPorDestino: mapa({ BOG: 1 }) }),
      candidato: vuelo(1, 'PEI', 'CTG'),
      esperado: null,
    },
  ];

  it.each(casos)('$nombre', ({ historial: h, candidato, esperado }) => {
    const r = puntuar([candidato], h, SIN_EXCLUSIONES);
    if (esperado === null) {
      expect(r).toEqual([]);
    } else {
      expect(r.map((v) => v.puntaje)).toEqual([esperado]);
    }
  });

  it('ordena por puntaje descendente y, en empate, por la salida más cercana y luego el código', () => {
    const h = historial({
      comprasPorDestino: mapa({ CTG: 1, SMR: 1, MDE: 2 }),
    });
    const r = puntuar(
      [
        vuelo(5, 'PEI', 'CTG', { salida: hora(9) }),
        vuelo(4, 'PEI', 'SMR', { salida: hora(3) }),
        vuelo(3, 'PEI', 'MDE', { salida: hora(20) }),
        vuelo(2, 'PEI', 'CTG', { salida: hora(3) }),
      ],
      h,
      SIN_EXCLUSIONES,
    );
    expect(r.map((v) => v.codigo)).toEqual([3, 2, 4, 5]);
  });

  it('toma como máximo 6 vuelos', () => {
    const h = historial({ comprasPorDestino: mapa({ CTG: 1 }) });
    const candidatos = Array.from({ length: 9 }, (_, i) =>
      vuelo(i + 1, 'PEI', 'CTG'),
    );
    const r = puntuar(candidatos, h, SIN_EXCLUSIONES);
    expect(r.map((v) => v.codigo)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('descarta los vuelos excluidos y las rutas excluidas aunque tengan puntaje', () => {
    const h = historial({
      comprasPorDestino: mapa({ BOG: 1, CTG: 1 }),
    });
    const r = puntuar(
      [
        vuelo(1, 'PEI', 'BOG'),
        vuelo(2, 'PEI', 'BOG'),
        vuelo(3, 'MDE', 'CTG'),
        vuelo(4, 'PEI', 'CTG'),
      ],
      h,
      {
        codigosVueloExcluidos: new Set([1]),
        rutasExcluidas: new Set([claveRuta('MDE', 'CTG')]),
      },
    );
    expect(r.map((v) => v.codigo)).toEqual([2, 4]);
  });

  it('sin candidatos devuelve una lista vacía', () => {
    expect(
      puntuar(
        [],
        historial({ comprasPorDestino: mapa({ CTG: 1 }) }),
        SIN_EXCLUSIONES,
      ),
    ).toEqual([]);
  });
});

describe('tieneHistorial (P6a)', () => {
  it('es falso sin compras ni búsquedas', () => {
    expect(tieneHistorial(historial())).toBe(false);
  });

  it.each([
    'comprasPorDestino',
    'comprasPorOrigen',
    'busquedasPorDestino',
    'busquedasPorOrigen',
  ] as const)('es verdadero con una fila en %s', (campo) => {
    expect(tieneHistorial(historial({ [campo]: mapa({ X: 1 }) }))).toBe(true);
  });
});

describe('esNueva (RC3)', () => {
  it.each([
    ['sin anterior y con vuelos', [], [1], true],
    ['sin anterior y sin vuelos', [], [], false],
    ['mismos vuelos', [1, 2], [2, 1], false],
    ['un subconjunto', [1, 2, 3], [2], false],
    ['uno distinto', [1, 2], [2, 7], true],
    ['nuevos vacíos', [1, 2], [], false],
  ] as [string, number[], number[], boolean][])('%s', (_n, a, b, esperado) => {
    expect(esNueva(a, b)).toBe(esperado);
  });
});

describe('periodoCumplido (RV14)', () => {
  const ahora = new Date('2030-06-10T12:00:00Z');
  const hace = (horas: number) => new Date(ahora.getTime() - horas * 3_600_000);

  it.each([
    ['fecha nula', null, true],
    ['hace 1 h', hace(1), false],
    ['hace 23 h 59 min', new Date(hace(24).getTime() + 60_000), false],
    ['hace exactamente 24 h', hace(24), true],
    ['hace 48 h', hace(48), true],
  ] as [string, Date | null, boolean][])('%s', (_n, fecha, esperado) => {
    expect(periodoCumplido(fecha, ahora)).toBe(esperado);
  });
});
