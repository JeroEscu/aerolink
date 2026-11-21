import { Clase } from '../../common/enums/clase.enum';
import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  abiertoAVenta,
  claseInicial,
  documentosRepetidos,
  hayAdulto,
  motivoRetiro,
  subtotal,
  tiquetesDisponiblesParaComprar,
  tiquetesDisponiblesParaReservar,
  vencimientoReserva,
  venceHoy,
} from './reglas-reserva';

const HORA = 3_600_000;
const AHORA = new Date('2026-11-20T15:00:00.000Z');
const desde = (horas: number) => new Date(AHORA.getTime() + horas * HORA);

describe('vencimientoReserva (J6, J7)', () => {
  it.each([
    // [descripción, horas hasta la salida, tipo, horas esperadas hasta el vencimiento]
    [
      'salida a 24 h + 1 h exacta (nacional): gana el plazo de 24 h',
      25,
      TipoVuelo.NACIONAL,
      24,
    ],
    [
      'salida a 24 h + 1 h + 1 min: gana el plazo de 24 h',
      25 + 1 / 60,
      TipoVuelo.NACIONAL,
      24,
    ],
    [
      'salida a 20 h (nacional): cierre de ventas, salida − 1 h',
      20,
      TipoVuelo.NACIONAL,
      19,
    ],
    [
      'salida a 26 h (internacional): salida − 3 h',
      26,
      TipoVuelo.INTERNACIONAL,
      23,
    ],
    [
      'salida a 28 h (internacional): gana el plazo de 24 h',
      28,
      TipoVuelo.INTERNACIONAL,
      24,
    ],
    [
      'salida a 27 h (internacional): empate, 24 h',
      27,
      TipoVuelo.INTERNACIONAL,
      24,
    ],
    ['salida a 200 h: 24 h', 200, TipoVuelo.NACIONAL, 24],
  ])('%s', (_d, horasSalida, tipo, esperado) => {
    expect(vencimientoReserva(AHORA, desde(horasSalida), tipo).getTime()).toBe(
      desde(esperado).getTime(),
    );
  });
});

describe('abiertoAVenta (J7 = U2)', () => {
  const vuelo = (
    horas: number,
    tipo: TipoVuelo,
    estado = EstadoVuelo.PROGRAMADO,
  ) => ({ estado, tipo, salida: desde(horas) });

  it.each([
    [1.01, TipoVuelo.NACIONAL, EstadoVuelo.PROGRAMADO, true],
    [1, TipoVuelo.NACIONAL, EstadoVuelo.PROGRAMADO, false],
    [50 / 60, TipoVuelo.NACIONAL, EstadoVuelo.PROGRAMADO, false],
    [3.01, TipoVuelo.INTERNACIONAL, EstadoVuelo.PROGRAMADO, true],
    [3, TipoVuelo.INTERNACIONAL, EstadoVuelo.PROGRAMADO, false],
    [2, TipoVuelo.INTERNACIONAL, EstadoVuelo.PROGRAMADO, false],
    [-1, TipoVuelo.NACIONAL, EstadoVuelo.PROGRAMADO, false],
    [48, TipoVuelo.NACIONAL, EstadoVuelo.CANCELADO, false],
    [48, TipoVuelo.NACIONAL, EstadoVuelo.REALIZADO, false],
  ])('salida en %f h, %s, %s: %s', (horas, tipo, estado, esperado) => {
    expect(abiertoAVenta(vuelo(horas, tipo, estado), AHORA)).toBe(esperado);
  });
});

describe('tiquetesDisponiblesParaReservar (J3)', () => {
  it.each([
    [0, 5],
    [3, 2],
    [4, 1],
    [5, 0],
    [7, 0],
  ])('con %i ya reservados quedan %i', (ya, esperado) => {
    expect(tiquetesDisponiblesParaReservar(ya)).toBe(esperado);
  });
});

describe('documentosRepetidos (X13)', () => {
  const v = (tipoDocumento: string, documento: string) => ({
    tipoDocumento,
    documento,
  });

  it('sin repetidos', () => {
    expect(
      documentosRepetidos([
        v('CEDULA_CIUDADANIA', '123456'),
        v('CEDULA_CIUDADANIA', '654321'),
      ]),
    ).toEqual([]);
  });

  it('marca el segundo viajero con el mismo tipo y número', () => {
    expect(
      documentosRepetidos([
        v('CEDULA_CIUDADANIA', '123456'),
        v('CEDULA_CIUDADANIA', '123456'),
      ]),
    ).toEqual([1]);
  });

  it('el mismo número con otro tipo no es repetido', () => {
    expect(
      documentosRepetidos([
        v('CEDULA_CIUDADANIA', '123456'),
        v('OTRO', '123456'),
      ]),
    ).toEqual([]);
  });

  it('normaliza mayúsculas, espacios y guiones', () => {
    expect(
      documentosRepetidos([
        v('PASAPORTE', 'ab-123 456'),
        v('PASAPORTE', 'AB123456'),
      ]),
    ).toEqual([1]);
  });

  it('con tres iguales marca el segundo y el tercero', () => {
    expect(
      documentosRepetidos([
        v('OTRO', 'ABCDE'),
        v('OTRO', 'ABCDE'),
        v('OTRO', 'ABCDE'),
      ]),
    ).toEqual([1, 2]);
  });
});

describe('hayAdulto (J5)', () => {
  const nac = (f: string) => ({ fechaNacimiento: f });
  // AHORA es el 20 de noviembre de 2026 en Colombia.
  it.each([
    ['cumple 18 hoy', [nac('2008-11-20')], true],
    ['cumple 18 mañana', [nac('2008-11-21')], false],
    ['uno menor y uno adulto', [nac('2015-01-01'), nac('1990-05-20')], true],
    ['todos menores', [nac('2015-01-01'), nac('2020-03-03')], false],
  ])('%s', (_d, viajeros, esperado) => {
    expect(hayAdulto(viajeros, AHORA)).toBe(esperado);
  });

  it('usa la fecha de Colombia: a las 02:00 UTC del 21 todavía es el 20 en Colombia', () => {
    const ahora = new Date('2026-11-21T02:00:00.000Z');
    expect(hayAdulto([nac('2008-11-21')], ahora)).toBe(false);
    expect(hayAdulto([nac('2008-11-20')], ahora)).toBe(true);
  });
});

describe('claseInicial (clarificación 6)', () => {
  const cupos = (economica: number, primera: number) => ({
    [Clase.ECONOMICA]: economica,
    [Clase.PRIMERA]: primera,
  });

  it.each([
    [
      'sin filtro y la económica alcanza',
      undefined,
      cupos(10, 10),
      3,
      Clase.ECONOMICA,
    ],
    [
      'filtro PRIMERA y alcanza',
      Clase.PRIMERA,
      cupos(10, 10),
      3,
      Clase.PRIMERA,
    ],
    [
      'sin filtro y la económica no alcanza: la otra',
      undefined,
      cupos(1, 10),
      3,
      Clase.PRIMERA,
    ],
    [
      'filtro PRIMERA y no alcanza: la económica',
      Clase.PRIMERA,
      cupos(10, 2),
      3,
      Clase.ECONOMICA,
    ],
    [
      'cupos justos en la preferida',
      Clase.PRIMERA,
      cupos(0, 3),
      3,
      Clase.PRIMERA,
    ],
    [
      'ninguna alcanza: queda la preferida',
      undefined,
      cupos(1, 1),
      3,
      Clase.ECONOMICA,
    ],
  ])('%s', (_d, filtro, c, pasajeros, esperado) => {
    expect(claseInicial(filtro, c, pasajeros)).toBe(esperado);
  });
});

describe('venceHoy (clarificación 7)', () => {
  // 2026-11-21T04:59:00Z = 23:59 del 20 en Colombia; 05:00Z = 00:00 del 21.
  it.each([
    ['23:59 de hoy en Colombia', '2026-11-21T04:59:00.000Z', true],
    ['00:00 de mañana en Colombia', '2026-11-21T05:00:00.000Z', false],
    ['00:00 de hoy en Colombia', '2026-11-20T05:00:00.000Z', true],
    ['23:59 de ayer en Colombia', '2026-11-20T04:59:00.000Z', false],
  ])('%s', (_d, vence, esperado) => {
    const ahora = new Date('2026-11-20T15:00:00.000Z');
    expect(venceHoy(new Date(vence), ahora)).toBe(esperado);
  });
});

describe('subtotal (DAT-3)', () => {
  it('multiplica con enteros exactos', () => {
    expect(subtotal('189000', 2)).toBe('378000');
    expect(subtotal('9007199254740993', 3)).toBe('27021597764222979');
  });
});

describe('tiquetesDisponiblesParaComprar (J3, N8)', () => {
  it.each([
    [0, 5],
    [4, 1],
    [5, 0],
    [7, 0],
  ])('con %i pagados quedan %i', (pagados, quedan) => {
    expect(tiquetesDisponiblesParaComprar(pagados)).toBe(quedan);
  });
});

describe('motivoRetiro (V11, J7)', () => {
  const vuelo = (
    estado: EstadoVuelo,
    tipo: TipoVuelo,
    horasHastaSalida: number,
  ) => ({ estado, tipo, salida: desde(horasHastaSalida) });

  it.each([
    ['cancelado', EstadoVuelo.CANCELADO, TipoVuelo.NACIONAL, 48, 'CANCELADO'],
    [
      'cancelado con salida pasada',
      EstadoVuelo.CANCELADO,
      TipoVuelo.NACIONAL,
      -2,
      'CANCELADO',
    ],
    ['realizado', EstadoVuelo.REALIZADO, TipoVuelo.NACIONAL, -5, 'REALIZADO'],
    [
      'PROGRAMADO con la salida ya pasada',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.NACIONAL,
      -1,
      'REALIZADO',
    ],
    [
      'PROGRAMADO que sale justo ahora',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.NACIONAL,
      0,
      'REALIZADO',
    ],
    [
      'nacional a 59 min',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.NACIONAL,
      59 / 60,
      'VENTA_CERRADA',
    ],
    [
      'nacional a exactamente 1 h',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.NACIONAL,
      1,
      'VENTA_CERRADA',
    ],
    [
      'internacional a 2 h 59 min',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.INTERNACIONAL,
      2 + 59 / 60,
      'VENTA_CERRADA',
    ],
    [
      'nacional a 1 h 1 min',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.NACIONAL,
      1 + 1 / 60,
      null,
    ],
    [
      'internacional a 3 h 1 min',
      EstadoVuelo.PROGRAMADO,
      TipoVuelo.INTERNACIONAL,
      3 + 1 / 60,
      null,
    ],
    ['abierto a 48 h', EstadoVuelo.PROGRAMADO, TipoVuelo.NACIONAL, 48, null],
  ])('%s', (_d, estado, tipo, horas, esperado) => {
    expect(motivoRetiro(vuelo(estado, tipo, horas), AHORA)).toBe(esperado);
  });
});
