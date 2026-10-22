import { AbstractControl, ValidatorFn } from '@angular/forms';

function mismoValor(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  return a === b;
}

/**
 * Errores que devuelve el servidor por campo (409, 400…). Se guardan aparte de los controles
 * porque un `setErrors` manual se borra cuando el control se vuelve a validar (p. ej. al
 * mostrarse otra vez su paso). El error vale mientras el valor sea el que el servidor rechazó:
 * al corregirlo, desaparece solo.
 */
export class ErroresServidor {
  private readonly errores = new Map<string, { valor: unknown; mensaje: string }>();

  /** Validador para agregar a los controles del campo. */
  validador(campo: string): ValidatorFn {
    return (control) => {
      const error = this.errores.get(campo);
      return error !== undefined && mismoValor(error.valor, control.value)
        ? { servidor: { mensaje: error.mensaje } }
        : null;
    };
  }

  /** Quita el error del servidor de un campo (p. ej. al reenviar el mismo valor). */
  limpiar(campo: string, control: AbstractControl): void {
    if (this.errores.delete(campo)) {
      control.updateValueAndValidity();
    }
  }

  /** Marca el campo con el error del servidor y lo da por tocado para que se muestre. */
  poner(campo: string, control: AbstractControl, mensaje: string): void {
    this.errores.set(campo, { valor: control.value, mensaje });
    control.updateValueAndValidity();
    control.markAsTouched();
  }
}
