import { tarjetaDeTiquetesSql } from './cadena-reserva';

describe('tarjetaDeTiquetesSql (V10)', () => {
  const sql = tarjetaDeTiquetesSql();

  it('sigue id_reserva_origen con una CTE recursiva hasta el PAGO', () => {
    expect(sql).toContain('WITH RECURSIVE cadena');
    expect(sql).toContain('o.id_reserva = c.id_reserva_origen');
    expect(sql).toContain("m.tipo = 'PAGO'");
    expect(sql).toContain('NOT EXISTS');
  });

  it('solo usa un parámetro y no lleva texto del usuario', () => {
    expect(sql.match(/\$\d+/g)).toEqual(['$1']);
    expect(sql).toContain('ANY($1::uuid[])');
    expect(tarjetaDeTiquetesSql()).toBe(sql);
  });

  it('devuelve la tarjeta y sus últimos 4 dígitos por tiquete', () => {
    expect(sql).toContain('c.id_tiquete');
    expect(sql).toContain('tj.id_tarjeta');
    expect(sql).toContain('right(tj.numero, 4) AS ultimos4');
  });

  it('corta los ciclos con un máximo de saltos', () => {
    expect(sql).toContain('c.saltos < 20');
  });
});
