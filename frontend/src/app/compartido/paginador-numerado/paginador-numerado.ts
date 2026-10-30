import { Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

/**
 * Paginador numerado: páginas en círculos (la actual rellena en Marino) y «Anterior» y
 * «Siguiente» como botones de texto. Muestra una ventana de cinco páginas alrededor de la actual.
 */
@Component({
  selector: 'app-paginador-numerado',
  imports: [MatButton, MatIcon],
  templateUrl: './paginador-numerado.html',
  styleUrl: './paginador-numerado.scss',
})
export class PaginadorNumerado {
  readonly pagina = input.required<number>();
  readonly total = input.required<number>();
  readonly tamano = input(10);
  readonly etiqueta = input('Páginas');
  readonly cambio = output<number>();

  protected readonly paginas = computed(() => Math.max(1, Math.ceil(this.total() / this.tamano())));

  protected readonly visibles = computed(() => {
    const ultima = this.paginas();
    const ancho = 5;
    let inicio = Math.max(1, this.pagina() - Math.floor(ancho / 2));
    const fin = Math.min(ultima, inicio + ancho - 1);
    inicio = Math.max(1, fin - ancho + 1);
    return Array.from({ length: fin - inicio + 1 }, (_, i) => inicio + i);
  });

  protected ir(pagina: number): void {
    if (pagina >= 1 && pagina <= this.paginas() && pagina !== this.pagina()) {
      this.cambio.emit(pagina);
    }
  }
}
