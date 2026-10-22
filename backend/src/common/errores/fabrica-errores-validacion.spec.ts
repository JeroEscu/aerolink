import { ValidationError } from 'class-validator';
import { fabricaErroresValidacion } from './fabrica-errores-validacion';

function error(
  property: string,
  constraints?: Record<string, string>,
  children?: ValidationError[],
): ValidationError {
  const e = new ValidationError();
  e.property = property;
  e.constraints = constraints;
  e.children = children;
  return e;
}

describe('fabricaErroresValidacion', () => {
  it('produce un ErrorApi 400 VALIDACION', () => {
    const resultado = fabricaErroresValidacion([
      error('correo', { isEmail: 'El correo no es válido.' }),
    ]);
    expect(resultado.estadoHttp).toBe(400);
    expect(resultado.codigo).toBe('VALIDACION');
    expect(resultado.message).toBe('Revisa los datos enviados.');
    expect(resultado.errores).toEqual([
      { campo: 'correo', mensaje: 'El correo no es válido.' },
    ]);
  });

  it('traduce el campo no declarado', () => {
    const resultado = fabricaErroresValidacion([
      error('rol', { whitelistValidation: 'property rol should not exist' }),
    ]);
    expect(resultado.errores).toEqual([
      { campo: 'rol', mensaje: 'Este campo no está permitido.' },
    ]);
  });

  it('reemplaza los mensajes por defecto en inglés', () => {
    const resultado = fabricaErroresValidacion([
      error('nombre', { isString: 'nombre must be a string' }),
    ]);
    expect(resultado.errores).toEqual([
      { campo: 'nombre', mensaje: 'El valor no es válido.' },
    ]);
  });

  it('aplana los errores anidados con el campo en notación de punto', () => {
    const resultado = fabricaErroresValidacion([
      error('direccion', undefined, [
        error('ciudad', { isNotEmpty: 'La ciudad es obligatoria.' }),
      ]),
    ]);
    expect(resultado.errores).toEqual([
      { campo: 'direccion.ciudad', mensaje: 'La ciudad es obligatoria.' },
    ]);
  });
});
