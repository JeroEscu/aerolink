import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import {
  DatosLote,
  ResolucionLote,
  accionPermitida,
  agruparTrasladados,
  conjuntoCompleto,
  resumirLote,
  sumarDigitos,
  validarLote,
} from './lote-fuerza-mayor';
import { CASOS_ACCION, CASOS_LOTE } from './lote-fuerza-mayor.casos';

// La tabla usa cadenas planas (para copiarla al frontend); aquí se adaptan a los tipos.
const comoDatos = (d: unknown) => d as DatosLote;
const comoResoluciones = (r: unknown) => r as ResolucionLote[];

describe('lote de fuerza mayor: tabla de casos (compartida con el frontend)', () => {
  it.each(CASOS_LOTE.map((c) => [c.nombre, c] as const))('%s', (_n, caso) => {
    const errores = validarLote(
      comoDatos(caso.datos),
      comoResoluciones(caso.resoluciones),
    );
    expect(errores.validacion).toEqual(caso.esperado.validacion);
    expect(errores.cupo).toEqual(caso.esperado.cupo);
    if (caso.esperado.resumen) {
      expect(
        resumirLote(comoDatos(caso.datos), comoResoluciones(caso.resoluciones)),
      ).toEqual(caso.esperado.resumen);
    }
  });

  it('los casos sin errores de validación tienen el conjunto completo', () => {
    for (const caso of CASOS_LOTE) {
      expect(
        conjuntoCompleto(
          comoDatos(caso.datos).reservas,
          comoResoluciones(caso.resoluciones),
        ),
      ).toBe(true);
    }
  });
});

describe('accionPermitida (V10)', () => {
  it.each(CASOS_ACCION.map((c) => [c.nombre, c] as const))('%s', (_n, caso) => {
    expect(
      accionPermitida({ idOrigen: 'A', idDestino: 'B' }, caso.candidato),
    ).toBe(caso.esperado);
  });
});

describe('conjuntoCompleto (V9)', () => {
  const { reservas } = comoDatos(CASOS_LOTE[0].datos);
  const todas = comoResoluciones([
    { idTiquete: 't1', tipo: 'REINTEGRAR' },
    { idTiquete: 't2', tipo: 'REINTEGRAR' },
    { idTiquete: 't3', tipo: 'REINTEGRAR' },
    { idTiquete: 't4', tipo: 'REINTEGRAR' },
  ]);

  it('exacto es completo', () => {
    expect(conjuntoCompleto(reservas, todas)).toBe(true);
  });

  it('con un tiquete faltante, uno desconocido o uno repetido no lo es', () => {
    expect(conjuntoCompleto(reservas, todas.slice(0, 3))).toBe(false);
    expect(
      conjuntoCompleto(reservas, [
        ...todas.slice(0, 3),
        { idTiquete: 'zz', tipo: TipoResolucion.REINTEGRAR },
      ]),
    ).toBe(false);
    expect(conjuntoCompleto(reservas, [...todas.slice(0, 3), todas[0]])).toBe(
      false,
    );
    expect(conjuntoCompleto(reservas, [...todas, todas[0]])).toBe(false);
  });

  it('sin tiquetes por resolver, la lista vacía es completa', () => {
    expect(conjuntoCompleto([], [])).toBe(true);
  });
});

describe('agruparTrasladados (V10)', () => {
  it('agrupa por reserva de origen y vuelo nuevo, ordenado por vuelo y reserva', () => {
    const { reservas } = comoDatos(CASOS_LOTE[0].datos);
    const grupos = agruparTrasladados(
      reservas,
      comoResoluciones([
        { idTiquete: 't4', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
        { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
        { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
        { idTiquete: 't3', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
      ]),
    );
    expect(grupos).toEqual([
      {
        idReservaOrigen: 'R1',
        idCliente: 'C1',
        codigoVueloNuevo: 1020,
        tipo: 'REPROGRAMAR',
        idsTiquete: ['t2', 't1'],
      },
      {
        idReservaOrigen: 'R2',
        idCliente: 'C2',
        codigoVueloNuevo: 1031,
        tipo: 'REUBICAR',
        idsTiquete: ['t4', 't3'],
      },
    ]);
  });

  it('los reintegrados no forman reserva nueva', () => {
    const { reservas } = comoDatos(CASOS_LOTE[0].datos);
    expect(
      agruparTrasladados(
        reservas,
        comoResoluciones([{ idTiquete: 't1', tipo: 'REINTEGRAR' }]),
      ),
    ).toEqual([]);
  });
});

describe('dinero en cadena de dígitos (DAT-3)', () => {
  it('suma sin perder precisión ni usar punto flotante', () => {
    expect(sumarDigitos(['157250', '2179750'])).toBe('2337000');
    expect(sumarDigitos(['9007199254740993', '1'])).toBe('9007199254740994');
    expect(sumarDigitos([])).toBe('0');
  });

  it('el total reintegrado suma los precios pagados', () => {
    const resumen = resumirLote(
      comoDatos(CASOS_LOTE[0].datos),
      comoResoluciones([
        { idTiquete: 't1', tipo: 'REINTEGRAR' },
        { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ]),
    );
    expect(resumen.totalReintegrado).toBe('400000');
    expect(resumen.reintegrados).toBe(2);
    expect(resumen.cuposUsados).toEqual([]);
    expect(resumen.reservasNuevas).toBe(0);
  });
});

describe('resumirLote: pendientes (B1.5b)', () => {
  it('un tiquete sin solución es pendiente y no suma', () => {
    const resumen = resumirLote(
      comoDatos(CASOS_LOTE[0].datos),
      comoResoluciones([{ idTiquete: 't1', tipo: 'REINTEGRAR' }]),
    );
    expect(resumen.total).toBe(4);
    expect(resumen.resueltos).toBe(1);
    expect(resumen.pendientes).toBe(3);
    expect(resumen.reservasPorCorregir).toEqual([]);
    expect(resumen.totalReintegrado).toBe('100000');
  });
});
