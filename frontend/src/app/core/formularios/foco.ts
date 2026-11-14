/** Lleva el foco al primer control inválido dentro de un elemento (campo, lista o casilla). */
export function enfocarPrimerInvalido(contenedor: HTMLElement): void {
  contenedor
    .querySelector<HTMLElement>(
      'input.ng-invalid, textarea.ng-invalid, mat-select.ng-invalid, mat-select[aria-invalid="true"], mat-checkbox.ng-invalid input',
    )
    ?.focus();
}
