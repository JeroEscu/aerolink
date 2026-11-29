import { describirError } from './describir-error';
import { ErrorSemillaDemo } from './semilla-demo.service';

describe('describirError', () => {
  it('muestra el mensaje de un error esperado', () => {
    expect(describirError(new ErrorSemillaDemo('Falta algo.'))).toBe(
      'Falta algo.',
    );
  });

  it('muestra código, restricción y tabla de un error de la base, sin valores', () => {
    const error = Object.assign(new Error('detalle con datos@x.co'), {
      driverError: {
        code: '23503',
        constraint: 'checkin_id_tiquete_fkey',
        table: 'checkin',
        detail: 'Key (id)=(secreto) is still referenced',
      },
    });
    const texto = describirError(error);
    expect(texto).toContain('código 23503');
    expect(texto).toContain('restricción checkin_id_tiquete_fkey');
    expect(texto).toContain('tabla checkin');
    expect(texto).not.toContain('secreto');
    expect(texto).not.toContain('datos@x.co');
  });

  it('un error desconocido da solo el mensaje general', () => {
    expect(describirError(new Error('x'))).toBe(
      'seed:demo falló. No se dejó nada a medias en la base de datos.',
    );
  });
});
