import { porcentajeVigenteSql, precioFinalSql, precioVueloSql } from './precio';

describe('porcentajeVigenteSql', () => {
  it('toma el máximo de las promociones activas del vuelo efectivamente PROGRAMADO', () => {
    const sql = porcentajeVigenteSql('v');
    expect(sql).toContain('max(p.porcentaje_descuento)');
    expect(sql).toContain('p.codigo_vuelo = v.codigo_vuelo');
    expect(sql).toContain('p.activa');
    expect(sql).toContain("v.estado = 'PROGRAMADO' AND v.salida > now()");
  });

  it.each(['', 'V', '1v', 'v; --', 'v.x', 'v x'])(
    'rechaza el alias no válido «%s»',
    (alias) => {
      expect(() => porcentajeVigenteSql(alias)).toThrow('Alias SQL no válido');
      expect(() => precioVueloSql(alias)).toThrow('Alias SQL no válido');
    },
  );
});

describe('precioFinalSql', () => {
  it('redondea en numeric exacto, con NULL como 0', () => {
    expect(precioFinalSql('v.costo_economica', '$1::int')).toBe(
      'round(v.costo_economica * (100 - COALESCE($1::int, 0)) / 100)',
    );
  });

  it.each(['v.costo_economica', 'vuelo.costo_primera', '$2::numeric'])(
    'acepta el costo «%s»',
    (costo) => {
      expect(() => precioFinalSql(costo, 'v.porcentaje')).not.toThrow();
    },
  );

  it.each([
    '',
    '100',
    'v.salida',
    'v.costo_economica; DROP TABLE vuelo',
    "'1'::numeric",
    '$1',
    'v.costo_economica + 1',
  ])('rechaza el costo no válido «%s»', (costo) => {
    expect(() => precioFinalSql(costo, '$1::int')).toThrow(
      'Costo SQL no válido',
    );
  });

  it.each(['1; DROP TABLE vuelo', '', '10 + 1', "'x'"])(
    'rechaza el porcentaje no válido «%s»',
    (porcentaje) => {
      expect(() => precioFinalSql('v.costo_economica', porcentaje)).toThrow(
        'Porcentaje SQL no válido',
      );
    },
  );

  it('acepta el porcentaje vigente de un vuelo', () => {
    expect(() =>
      precioFinalSql('v.costo_primera', porcentajeVigenteSql('v')),
    ).not.toThrow();
  });
});

describe('precioVueloSql', () => {
  it('trae promoción y los dos precios finales', () => {
    const sql = precioVueloSql('v');
    expect(sql).toContain('AS promocion');
    expect(sql).toContain('AS precio_economica');
    expect(sql).toContain('AS precio_primera');
    expect(sql).toContain('v.costo_economica');
    expect(sql).toContain('v.costo_primera');
  });
});
