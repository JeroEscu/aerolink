import { ValidationErrors, ValidatorFn } from '@angular/forms';

/*
 * Espejo de las reglas de costos del backend solo para dar respuesta inmediata (ARQ-5): el
 * backend valida siempre. Los costos son enteros de 1 a 99.999.999 (DAT-3).
 */

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

/** Solo los dígitos de un texto («3.350.000» pasa a «3350000»). */
export function digitosDeCosto(valor: string): string {
  return valor.replace(/\D/g, '');
}

/** Separador de miles visual: «3350000» pasa a «3.350.000». */
export function conMiles(digitos: string): string {
  return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function error(clave: string, mensaje: string): ValidationErrors {
  return { [clave]: { mensaje } };
}

export const costoValido: ValidatorFn = (control) => {
  const digitos = digitosDeCosto(textoDe(control.value));
  if (digitos === '') {
    return { required: true };
  }
  if (digitos.startsWith('0')) {
    return error('costo', 'Escribe un número entero mayor que 0.');
  }
  if (digitos.length > 8) {
    return error('costo', 'El costo máximo es $ 99.999.999.');
  }
  return null;
};

/** Primera clase no puede costar menos que económica (solo opina si ambos costos son válidos). */
export const primeraNoMenorQueEconomica: ValidatorFn = (control) => {
  const economica = digitosDeCosto(textoDe(control.parent?.get('costoEconomica')?.value));
  const primera = digitosDeCosto(textoDe(control.value));
  if (economica === '' || primera === '' || economica.length > 8 || primera.length > 8) {
    return null;
  }
  return Number(primera) < Number(economica)
    ? error('primera', 'El costo de primera clase no puede ser menor que el de económica.')
    : null;
};
