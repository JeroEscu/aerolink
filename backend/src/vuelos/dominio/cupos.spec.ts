import { Clase } from '../../common/enums/clase.enum';
import { CUENTA_COMO_VENTA, cuposClaseSql } from './cupos';

describe('cupos (dominio)', () => {
  it('CUENTA_COMO_VENTA cuenta PAGADA y RESERVADA vigente (V5)', () => {
    const sql = CUENTA_COMO_VENTA('r');
    expect(sql).toContain("r.estado = 'PAGADA'");
    expect(sql).toContain(
      "r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()",
    );
    expect(sql).not.toContain('EN_CARRITO');
  });

  it('cuposClaseSql resta de la capacidad de la clase los tiquetes que cuentan como venta', () => {
    const sql = cuposClaseSql('v', Clase.PRIMERA);
    expect(sql).toContain("WHEN 'NACIONAL' THEN 25 ELSE 50 END");
    expect(sql).toContain("tc.clase = 'PRIMERA'");
    expect(sql).toContain('rc.codigo_vuelo = v.codigo_vuelo');
    expect(sql).toContain(CUENTA_COMO_VENTA('rc'));
    expect(sql).toMatch(/\)::int$/);
  });

  it('usa la capacidad de económica para ECONOMICA', () => {
    expect(cuposClaseSql('v', Clase.ECONOMICA)).toContain(
      "WHEN 'NACIONAL' THEN 125 ELSE 200 END",
    );
  });

  it.each(['', 'v; DROP TABLE vuelo', 'V', '1v', 'v.x', 'rc', 'tc'])(
    'rechaza el alias %p',
    (alias) => {
      expect(() => cuposClaseSql(alias, Clase.ECONOMICA)).toThrow(
        'Alias SQL no válido',
      );
    },
  );

  it('rechaza una clase que no es del enum', () => {
    expect(() => cuposClaseSql('v', "X' OR 1=1" as Clase)).toThrow(
      'Clase no válida',
    );
  });
});
