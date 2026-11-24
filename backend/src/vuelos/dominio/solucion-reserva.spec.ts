import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import {
  DatosSolucion,
  SolucionTiquete,
  accionPermitida,
  agruparTrasladados,
  conjuntoCompleto,
  incluyeMenor,
  resumirSolucion,
  sumarDigitos,
  validarSolucion,
} from './solucion-reserva';
import { CASOS_ACCION, CASOS_SOLUCION } from './solucion-reserva.casos';

// La tabla usa cadenas planas (para copiarla al frontend); aquí se adaptan a los tipos.
const comoDatos = (d: unknown) => d as DatosSolucion;
const comoSoluciones = (s: unknown) => s as SolucionTiquete[];

describe('solución de una reserva: tabla de casos (compartida con el frontend)', () => {
  it.each(CASOS_SOLUCION.map((c) => [c.nombre, c] as const))(
    '%s',
    (_n, caso) => {
      const errores = validarSolucion(
        comoDatos(caso.datos),
        comoSoluciones(caso.soluciones),
      );
      expect(errores.validacion).toEqual(caso.esperado.validacion);
      expect(errores.cupo).toEqual(caso.esperado.cupo);
      if (caso.esperado.resumen) {
        expect(
          resumirSolucion(
            comoDatos(caso.datos),
            comoSoluciones(caso.soluciones),
          ),
        ).toEqual(caso.esperado.resumen);
      }
    },
  );

  it('los casos de la tabla tienen el conjunto completo de tiquetes', () => {
    for (const caso of CASOS_SOLUCION) {
      expect(
        conjuntoCompleto(
          comoDatos(caso.datos).reserva,
          comoSoluciones(caso.soluciones),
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

describe('conjuntoCompleto (E6: todo o nada)', () => {
  const { reserva } = comoDatos(CASOS_SOLUCION[0].datos);
  const todas = comoSoluciones([
    { idTiquete: 't1', tipo: 'REINTEGRAR' },
    { idTiquete: 't2', tipo: 'REINTEGRAR' },
    { idTiquete: 't3', tipo: 'REINTEGRAR' },
  ]);

  it('exacto es completo', () => {
    expect(conjuntoCompleto(reserva, todas)).toBe(true);
  });

  it('en cualquier orden también', () => {
    expect(conjuntoCompleto(reserva, [...todas].reverse())).toBe(true);
  });

  it('con un tiquete faltante no lo es', () => {
    expect(conjuntoCompleto(reserva, todas.slice(0, 2))).toBe(false);
    expect(conjuntoCompleto(reserva, [])).toBe(false);
  });

  it('con un tiquete desconocido o ajeno no lo es', () => {
    expect(
      conjuntoCompleto(reserva, [
        ...todas.slice(0, 2),
        { idTiquete: 'zz', tipo: TipoResolucion.REINTEGRAR },
      ]),
    ).toBe(false);
    expect(
      conjuntoCompleto(reserva, [
        ...todas,
        { idTiquete: 'zz', tipo: TipoResolucion.REINTEGRAR },
      ]),
    ).toBe(false);
  });

  it('con un tiquete repetido no lo es', () => {
    expect(conjuntoCompleto(reserva, [...todas.slice(0, 2), todas[0]])).toBe(
      false,
    );
    expect(conjuntoCompleto(reserva, [...todas, todas[0]])).toBe(false);
  });
});

describe('incluyeMenor (V10, RF-27)', () => {
  it('es cierto solo si algún viajero es menor', () => {
    expect(incluyeMenor(comoDatos(CASOS_SOLUCION[0].datos).reserva)).toBe(
      false,
    );
    expect(incluyeMenor(comoDatos(CASOS_SOLUCION[2].datos).reserva)).toBe(true);
  });
});

describe('agruparTrasladados (V10)', () => {
  const { reserva } = comoDatos(CASOS_SOLUCION[0].datos);

  it('agrupa por vuelo nuevo, ordenado por código de vuelo', () => {
    const grupos = agruparTrasladados(
      reserva,
      comoSoluciones([
        { idTiquete: 't3', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
        { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
        { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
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
        idReservaOrigen: 'R1',
        idCliente: 'C1',
        codigoVueloNuevo: 1031,
        tipo: 'REUBICAR',
        idsTiquete: ['t3'],
      },
    ]);
  });

  it('los reembolsados no forman reserva nueva', () => {
    expect(
      agruparTrasladados(
        reserva,
        comoSoluciones([{ idTiquete: 't1', tipo: 'REINTEGRAR' }]),
      ),
    ).toEqual([]);
  });

  it('ignora los tiquetes que no son de la reserva', () => {
    expect(
      agruparTrasladados(
        reserva,
        comoSoluciones([
          { idTiquete: 'zz', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
        ]),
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

  it('el total a reembolsar suma los precios pagados', () => {
    const resumen = resumirSolucion(
      comoDatos(CASOS_SOLUCION[0].datos),
      comoSoluciones([
        { idTiquete: 't1', tipo: 'REINTEGRAR' },
        { idTiquete: 't2', tipo: 'REINTEGRAR' },
        { idTiquete: 't3', tipo: 'REINTEGRAR' },
      ]),
    );
    expect(resumen.totalReintegrado).toBe('480000');
    expect(resumen.reintegrados).toBe(3);
    expect(resumen.cuposUsados).toEqual([]);
    expect(resumen.reservasNuevas).toBe(0);
  });
});

describe('resumirSolucion: pendientes («Faltan N viajeros»)', () => {
  it('un viajero sin solución es pendiente y no suma', () => {
    const resumen = resumirSolucion(
      comoDatos(CASOS_SOLUCION[0].datos),
      comoSoluciones([{ idTiquete: 't1', tipo: 'REINTEGRAR' }]),
    );
    expect(resumen.total).toBe(3);
    expect(resumen.resueltos).toBe(1);
    expect(resumen.pendientes).toBe(2);
    expect(resumen.menorSinUnificar).toBe(false);
    expect(resumen.totalReintegrado).toBe('100000');
  });

  it('sin ninguna solución, todos son pendientes', () => {
    const resumen = resumirSolucion(comoDatos(CASOS_SOLUCION[0].datos), []);
    expect(resumen).toMatchObject({
      total: 3,
      resueltos: 0,
      pendientes: 3,
      totalReintegrado: '0',
      reservasNuevas: 0,
    });
  });
});
