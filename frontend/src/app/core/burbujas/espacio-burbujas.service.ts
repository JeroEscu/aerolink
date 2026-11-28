import { computed, Injectable, signal } from '@angular/core';

/**
 * Alto de las barras de acción fijas de abajo de la pantalla actual (DESIGN §7.4): las burbujas
 * flotantes suben esa distancia para no taparlas. Cada barra se registra con `appAccionFija`.
 */
@Injectable({ providedIn: 'root' })
export class EspacioBurbujasService {
  private readonly altos = signal<ReadonlyMap<symbol, number>>(new Map());

  /** Alto, en px, de la barra fija más alta registrada (0 si no hay ninguna). */
  readonly altoAccionFija = computed(() => Math.max(0, ...this.altos().values()));

  publicar(clave: symbol, alto: number): void {
    if (this.altos().get(clave) === alto) {
      return;
    }
    this.altos.update((actual) => new Map(actual).set(clave, alto));
  }

  retirar(clave: symbol): void {
    if (!this.altos().has(clave)) {
      return;
    }
    this.altos.update((actual) => {
      const copia = new Map(actual);
      copia.delete(clave);
      return copia;
    });
  }
}
