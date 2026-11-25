import { Clase } from '../../common/enums/clase.enum';
import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  abiertoAVenta,
  claseInicial,
  compraCancelable,
  compraCancelableSql,
  documentosRepetidos,
  etiquetaReserva,
  etiquetaReservaSql,
  hayAdulto,
  historialSql,
  mensajeCompraNoCancelablePorHora,
  mensajeCompraYaCancelada,
  MENSAJE_COMPRA_VUELO_NO_PROGRAMADO,
  motivoRetiro,
  subtotal,
  tiquetesDisponiblesParaComprar,
  tiquetesDisponiblesParaReservar,
  vencimientoReserva,
  venceHoy,
} from './reglas-reserva';
import {
  pendienteVencidaSql,
  pendienteVigenteSql,
  reembolsoAutomaticoSql,
} from '../../vuelos/dominio/pendiente-solucion';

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

describe('compraCancelable (L2)', () => {
  it.each([
    ['más de 1 h', 3, true],
    ['1 h y 1 minuto', 1 + 1 / 60, true],
    ['exactamente 1 h', 1, false],
    ['menos de 1 h', 0.5, false],
    ['ya salió', -2, false],
  ])('%s -> %s (nacional e internacional por igual)', (_d, horas, esperado) => {
    expect(compraCancelable(desde(horas), AHORA)).toBe(esperado);
  });
});

describe('compraCancelableSql', () => {
  it('usa la hora de la base y la constante', () => {
    expect(compraCancelableSql('v')).toBe(
      `(v.salida > now() + 1 * interval '1 hour')`,
    );
  });
  it('rechaza un alias que no es un identificador', () => {
    expect(() => compraCancelableSql('v; DROP')).toThrow();
  });
});

describe('mensajeCompraNoCancelablePorHora (HU18-V3)', () => {
  it('sale hoy: «hoy a las HH:MM» en la hora del origen', () => {
    // 15:00 UTC = 10:00 en Bogotá; la salida a las 10:40 del mismo día.
    const salida = new Date(AHORA.getTime() + 40 * 60_000);
    expect(
      mensajeCompraNoCancelablePorHora(
        salida,
        'America/Bogota',
        'Bogotá',
        AHORA,
      ),
    ).toBe(
      'Solo se puede cancelar hasta 1 hora antes de la salida. El vuelo sale hoy a las 10:40, en menos de 1 hora.',
    );
  });

  it('sale otro día en el origen: «el DD/MM/AAAA a las HH:MM»', () => {
    // 23:50 del 20/11 en Bogotá; el vuelo sale a las 00:30 del 21/11.
    const ahora = new Date('2026-11-21T04:50:00.000Z');
    const salida = new Date('2026-11-21T05:30:00.000Z');
    expect(
      mensajeCompraNoCancelablePorHora(
        salida,
        'America/Bogota',
        'Bogotá',
        ahora,
      ),
    ).toContain('El vuelo sale el 21/11/2026 a las 00:30,');
  });
});

describe('mensajes de compra no cancelable', () => {
  it('vuelo cancelado o realizado y ya cancelada', () => {
    expect(MENSAJE_COMPRA_VUELO_NO_PROGRAMADO).toBe(
      'No puedes cancelar esta compra: el vuelo ya salió o fue cancelado.',
    );
    expect(mensajeCompraYaCancelada('R000123')).toBe(
      'La compra R000123 ya está cancelada.',
    );
  });
});

describe('etiquetaReserva (L4, V4, V5, E6, E7)', () => {
  const { PROGRAMADO, REALIZADO, CANCELADO } = EstadoVuelo;
  // [descripción, estado, vencida, vuelo efectivo, pendiente, plazoVencido, automatica, esperada]
  it.each([
    [
      'RESERVADA vigente',
      'RESERVADA',
      false,
      PROGRAMADO,
      false,
      false,
      false,
      'RESERVADA',
    ],
    [
      'RESERVADA con el plazo pasado',
      'RESERVADA',
      true,
      PROGRAMADO,
      false,
      false,
      false,
      'VENCIDA',
    ],
    [
      'VENCIDA guardada',
      'VENCIDA',
      false,
      PROGRAMADO,
      false,
      false,
      false,
      'VENCIDA',
    ],
    [
      'CANCELADA',
      'CANCELADA',
      false,
      PROGRAMADO,
      false,
      false,
      false,
      'CANCELADA',
    ],
    [
      'CANCELADA de un vuelo cancelado',
      'CANCELADA',
      false,
      CANCELADO,
      true,
      false,
      false,
      'CANCELADA',
    ],
    [
      'PAGADA de un vuelo por salir',
      'PAGADA',
      false,
      PROGRAMADO,
      false,
      false,
      false,
      'PAGADA',
    ],
    [
      'PAGADA de un vuelo REALIZADO',
      'PAGADA',
      false,
      REALIZADO,
      false,
      false,
      false,
      'REALIZADA',
    ],
    [
      'PAGADA de un vuelo CANCELADO resuelta por el comprador',
      'PAGADA',
      false,
      CANCELADO,
      false,
      false,
      false,
      'CANCELADA_AEROLINEA',
    ],
    [
      'PAGADA de un vuelo CANCELADO pendiente con plazo vigente',
      'PAGADA',
      false,
      CANCELADO,
      true,
      false,
      false,
      'ELIGE_SOLUCION',
    ],
    [
      'PAGADA de un vuelo CANCELADO pendiente con plazo vencido',
      'PAGADA',
      false,
      CANCELADO,
      true,
      true,
      false,
      'REEMBOLSADA_AUTOMATICAMENTE',
    ],
    [
      'PAGADA de un vuelo CANCELADO con resolución automática',
      'PAGADA',
      false,
      CANCELADO,
      false,
      true,
      true,
      'REEMBOLSADA_AUTOMATICAMENTE',
    ],
    [
      'pendiente de un vuelo por salir (no aplica)',
      'PAGADA',
      false,
      PROGRAMADO,
      true,
      false,
      false,
      'PAGADA',
    ],
  ] as const)(
    '%s',
    (
      _d,
      estado,
      vencida,
      vueloEfectivo,
      pendiente,
      plazoVencido,
      automatica,
      esperada,
    ) => {
      expect(
        etiquetaReserva({
          estado,
          vencida,
          estadoVueloEfectivo: vueloEfectivo,
          pendiente,
          plazoVencido,
          automatica,
        }),
      ).toBe(esperada);
    },
  );
});

describe('etiquetaReservaSql e historialSql', () => {
  it('el CASE replica la función: mismas ramas y la hora de la base', () => {
    const sql = etiquetaReservaSql('r', 'v');
    expect(sql).toContain(
      "r.estado = 'RESERVADA' AND r.fecha_vencimiento <= now() THEN 'VENCIDA'",
    );
    expect(sql).toContain(
      `${pendienteVigenteSql('r', 'v')} THEN 'ELIGE_SOLUCION'`,
    );
    expect(sql).toContain(
      `${pendienteVencidaSql('r', 'v')} THEN 'REEMBOLSADA_AUTOMATICAMENTE'`,
    );
    expect(sql).toContain(
      `r.estado = 'PAGADA' AND v.estado = 'CANCELADO' AND ${reembolsoAutomaticoSql('r')} THEN 'REEMBOLSADA_AUTOMATICAMENTE'`,
    );
    expect(sql).toContain(
      "r.estado = 'PAGADA' AND v.estado = 'CANCELADO' THEN 'CANCELADA_AEROLINEA'",
    );
    expect(sql).toContain(
      "r.estado = 'PAGADA' AND NOT (v.estado = 'PROGRAMADO' AND v.salida > now()) THEN 'REALIZADA'",
    );
    expect(sql).toContain('ELSE r.estado');
  });
  it('el orden de las ramas pone la pendiente antes que CANCELADA_AEROLINEA', () => {
    const sql = etiquetaReservaSql('r', 'v');
    const vigente = sql.indexOf("THEN 'ELIGE_SOLUCION'");
    const vencida = sql.indexOf("THEN 'REEMBOLSADA_AUTOMATICAMENTE'");
    const aerolinea = sql.indexOf("THEN 'CANCELADA_AEROLINEA'");
    expect(vigente).toBeGreaterThan(-1);
    expect(vigente).toBeLessThan(vencida);
    expect(vencida).toBeLessThan(aerolinea);
  });
  it('el filtro del historial deja fuera lo vigente, lo que está por salir y las pendientes con plazo vigente', () => {
    const sql = historialSql('r', 'v');
    expect(sql).toContain("r.estado IN ('VENCIDA', 'CANCELADA')");
    expect(sql).toContain(
      "r.estado = 'RESERVADA' AND r.fecha_vencimiento <= now()",
    );
    expect(sql).toContain(
      "r.estado = 'PAGADA' AND NOT (v.estado = 'PROGRAMADO' AND v.salida > now())",
    );
    expect(sql).toContain(`AND NOT ${pendienteVigenteSql('r', 'v')}`);
    expect(sql).not.toContain(pendienteVencidaSql('r', 'v'));
  });
  it('rechazan un alias que no es un identificador', () => {
    expect(() => etiquetaReservaSql('r; DROP', 'v')).toThrow();
    expect(() => historialSql('r', 'v--')).toThrow();
  });
});
