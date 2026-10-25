import { FormControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { ErroresServidor } from '../../core/formularios/errores-servidor';

/** Código ISO del país que pide departamento y municipio (CC1). */
export const CODIGO_COLOMBIA = 'CO';

export const MENSAJE_ELIGE_PAIS = 'Elige un país de la lista.';
export const MENSAJE_ELIGE_DEPARTAMENTO = 'Elige el departamento.';
export const MENSAJE_ELIGE_MUNICIPIO = 'Elige el municipio.';
export const MENSAJE_LISTAS_PENDIENTES = 'Espera a que cargue la lista para continuar.';

export interface ControlesLugar {
  paisNacimiento: FormControl<string>;
  departamentoNacimiento: FormControl<string>;
  municipioNacimiento: FormControl<string>;
}

/** Lo único que necesita el selector: un grupo (o cualquier objeto) con los tres controles. */
export interface ConControlesLugar {
  controls: ControlesLugar;
}

export interface ValoresLugar {
  paisNacimiento: string;
  departamentoNacimiento: string;
  municipioNacimiento: string;
}

const listasListas = new WeakMap<FormControl, boolean>();

const obligatorio =
  (mensaje: string) =>
  (control: { value: unknown }): ValidationErrors | null =>
    typeof control.value === 'string' && control.value !== '' ? null : { elige: { mensaje } };

const listasCargadas: ValidatorFn = (control) =>
  listasListas.get(control as FormControl)
    ? null
    : { listas: { mensaje: MENSAJE_LISTAS_PENDIENTES } };

/**
 * Los tres controles del lugar de nacimiento. Colombia viene elegida; departamento y municipio solo
 * se piden con Colombia (cuando no aplican, el selector los deshabilita y quedan fuera de la
 * validación). Mientras falten las listas, el país es inválido: no se envía el formulario.
 */
export function crearControlesLugar(servidor: ErroresServidor): ControlesLugar {
  const controlPais = new FormControl(CODIGO_COLOMBIA, {
    nonNullable: true,
    validators: [
      obligatorio(MENSAJE_ELIGE_PAIS),
      listasCargadas,
      servidor.validador('paisNacimiento'),
    ],
  });
  return {
    paisNacimiento: controlPais,
    departamentoNacimiento: new FormControl('', {
      nonNullable: true,
      validators: [
        obligatorio(MENSAJE_ELIGE_DEPARTAMENTO),
        servidor.validador('departamentoNacimiento'),
      ],
    }),
    municipioNacimiento: new FormControl('', {
      nonNullable: true,
      validators: [obligatorio(MENSAJE_ELIGE_MUNICIPIO), servidor.validador('municipioNacimiento')],
    }),
  };
}

/** El selector avisa si ya tiene las listas (true) o no (false: carga o error). */
export function marcarListasLugar(controles: ControlesLugar, listas: boolean): void {
  listasListas.set(controles.paisNacimiento, listas);
  controles.paisNacimiento.updateValueAndValidity({ emitEvent: false });
}

/** El lugar para el cuerpo `multipart`: departamento y municipio solo si el país es Colombia. */
export function agregarLugarNacimiento(cuerpo: FormData, lugar: ValoresLugar): void {
  cuerpo.append('paisNacimiento', lugar.paisNacimiento);
  if (lugar.paisNacimiento === CODIGO_COLOMBIA) {
    cuerpo.append('departamentoNacimiento', lugar.departamentoNacimiento);
    cuerpo.append('municipioNacimiento', lugar.municipioNacimiento);
  }
}
