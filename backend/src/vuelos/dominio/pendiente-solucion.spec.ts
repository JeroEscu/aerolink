import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  enPlazo,
  pendienteSolucionSql,
  pendienteVencidaSql,
  pendienteVigenteSql,
  plazoSolucion,
  plazoSolucionSql,
  reembolsoAutomaticoSql,
  sinResolucionSql,
} from './pendiente-solucion';

const SALIDA = new Date('2026-12-10T15:00:00Z');

describe('plazoSolucion (E6)', () => {
  it('nacional: la salida menos 1 hora', () => {
    expect(plazoSolucion(SALIDA, TipoVuelo.NACIONAL)).toEqual(
      new Date('2026-12-10T14:00:00Z'),
    );
  });

  it('internacional: la salida menos 3 horas', () => {
    expect(plazoSolucion(SALIDA, TipoVuelo.INTERNACIONAL)).toEqual(
      new Date('2026-12-10T12:00:00Z'),
    );
  });

  it('no modifica la fecha recibida', () => {
    const salida = new Date(SALIDA);
    plazoSolucion(salida, TipoVuelo.NACIONAL);
    expect(salida).toEqual(SALIDA);
  });
});

describe('enPlazo (E7): ahora < plazo', () => {
  const plazo = plazoSolucion(SALIDA, TipoVuelo.NACIONAL);

  it.each([
    ['1 ms antes del plazo nacional', -1, true],
    ['en el plazo nacional exacto', 0, false],
    ['1 ms después del plazo nacional', 1, false],
  ])('%s', (_nombre, desplazamientoMs, esperado) => {
    expect(enPlazo(plazo, new Date(plazo.getTime() + desplazamientoMs))).toBe(
      esperado,
    );
  });

  it.each([
    ['1 ms antes del plazo internacional', -1, true],
    ['en el plazo internacional exacto', 0, false],
    ['1 ms después del plazo internacional', 1, false],
  ])('%s', (_nombre, desplazamientoMs, esperado) => {
    const p = plazoSolucion(SALIDA, TipoVuelo.INTERNACIONAL);
    expect(enPlazo(p, new Date(p.getTime() + desplazamientoMs))).toBe(esperado);
  });

  it('un vuelo internacional vence antes que uno nacional con la misma salida', () => {
    const ahora = new Date('2026-12-10T12:30:00Z');
    expect(enPlazo(plazoSolucion(SALIDA, TipoVuelo.NACIONAL), ahora)).toBe(
      true,
    );
    expect(enPlazo(plazoSolucion(SALIDA, TipoVuelo.INTERNACIONAL), ahora)).toBe(
      false,
    );
  });
});

describe('plazoSolucionSql', () => {
  it('usa las horas de VISIBILIDAD_HORAS (1 nacional, 3 internacional)', () => {
    expect(plazoSolucionSql('v')).toBe(
      "(v.salida - (CASE v.tipo WHEN 'NACIONAL' THEN 1 ELSE 3 END) * interval '1 hour')",
    );
  });
});

describe('fragmentos SQL de pendiente', () => {
  it('sinResolucionSql busca resoluciones en cualquier tiquete de la reserva', () => {
    const sql = sinResolucionSql('r');
    expect(sql).toContain('NOT EXISTS');
    expect(sql).toContain('t_ps.id_reserva = r.id_reserva');
    expect(sql).toContain('ra_ps.id_tiquete = t_ps.id_tiquete');
  });

  it('pendienteSolucionSql exige PAGADA, vuelo CANCELADO y sin resolución', () => {
    const sql = pendienteSolucionSql('r', 'v');
    expect(sql).toContain("r.estado = 'PAGADA'");
    expect(sql).toContain("v.estado = 'CANCELADO'");
    expect(sql).toContain(sinResolucionSql('r'));
  });

  it('vigente compara con < y vencida con >= contra el mismo plazo', () => {
    const plazo = plazoSolucionSql('v');
    expect(pendienteVigenteSql('r', 'v')).toBe(
      `(${pendienteSolucionSql('r', 'v')} AND now() < ${plazo})`,
    );
    expect(pendienteVencidaSql('r', 'v')).toBe(
      `(${pendienteSolucionSql('r', 'v')} AND now() >= ${plazo})`,
    );
  });

  it('acepta un marcador $n::timestamptz como hora', () => {
    expect(pendienteVencidaSql('r', 'v', '$2::timestamptz')).toContain(
      '$2::timestamptz >= ',
    );
    expect(pendienteVigenteSql('r', 'v', '$10::timestamptz')).toContain(
      '$10::timestamptz < ',
    );
  });

  it('reembolsoAutomaticoSql mira la columna automatica de los tiquetes de la reserva', () => {
    const sql = reembolsoAutomaticoSql('r');
    expect(sql).toContain('t_ra.id_reserva = r.id_reserva');
    expect(sql).toContain('ra_ra.automatica');
  });

  it.each(['', 'r; DROP TABLE reserva', 'R', '1r', 'r.x', 't_ps', 'ra_ra'])(
    'rechaza el alias %p',
    (alias) => {
      expect(() => sinResolucionSql(alias)).toThrow('Alias SQL no válido');
      expect(() => pendienteSolucionSql(alias, 'v')).toThrow(
        'Alias SQL no válido',
      );
      expect(() => pendienteSolucionSql('r', alias)).toThrow(
        'Alias SQL no válido',
      );
      expect(() => plazoSolucionSql(alias)).toThrow('Alias SQL no válido');
      expect(() => pendienteVigenteSql('r', alias)).toThrow(
        'Alias SQL no válido',
      );
      expect(() => pendienteVencidaSql(alias, 'v')).toThrow(
        'Alias SQL no válido',
      );
      expect(() => reembolsoAutomaticoSql(alias)).toThrow(
        'Alias SQL no válido',
      );
    },
  );

  it.each([
    '',
    'now',
    'now(); DROP TABLE reserva',
    '$1',
    '$0::timestamptz',
    '$1::text',
    "'2026-01-01'::timestamptz",
    ' now()',
  ])('rechaza la hora %p', (ahora) => {
    expect(() => pendienteVigenteSql('r', 'v', ahora)).toThrow(
      'Hora SQL no válida',
    );
    expect(() => pendienteVencidaSql('r', 'v', ahora)).toThrow(
      'Hora SQL no válida',
    );
  });
});
