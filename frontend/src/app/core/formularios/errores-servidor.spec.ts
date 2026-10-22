import { FormControl } from '@angular/forms';
import { ErroresServidor } from './errores-servidor';

describe('ErroresServidor', () => {
  it('el error vale mientras el valor sea el rechazado y desaparece al corregirlo', () => {
    const servidor = new ErroresServidor();
    const control = new FormControl('ana', [servidor.validador('usuario')]);
    expect(control.errors).toBeNull();

    servidor.poner('usuario', control, 'Ese usuario ya existe.');
    expect(control.errors).toEqual({ servidor: { mensaje: 'Ese usuario ya existe.' } });
    expect(control.touched).toBe(true);

    control.setValue('ana2');
    expect(control.errors).toBeNull();
    control.setValue('ana');
    expect(control.errors).not.toBeNull();
  });

  it('sobrevive a que el control se vuelva a validar (p. ej. al volver a su paso)', () => {
    const servidor = new ErroresServidor();
    const control = new FormControl('ana', [servidor.validador('usuario')]);
    servidor.poner('usuario', control, 'Repetido.');
    control.updateValueAndValidity({ emitEvent: false });
    expect(control.errors?.['servidor']).toBeTruthy();
  });

  it('compara las fechas por su valor', () => {
    const servidor = new ErroresServidor();
    const control = new FormControl<Date | null>(new Date(1998, 2, 14), [
      servidor.validador('fechaNacimiento'),
    ]);
    servidor.poner('fechaNacimiento', control, 'No válida.');
    control.setValue(new Date(1998, 2, 14));
    expect(control.errors).not.toBeNull();
    control.setValue(new Date(1998, 2, 15));
    expect(control.errors).toBeNull();
  });

  it('cada campo tiene su propio error', () => {
    const servidor = new ErroresServidor();
    const a = new FormControl('x', [servidor.validador('a')]);
    const b = new FormControl('x', [servidor.validador('b')]);
    servidor.poner('a', a, 'Error de a.');
    b.updateValueAndValidity();
    expect(a.errors).not.toBeNull();
    expect(b.errors).toBeNull();
  });
});
