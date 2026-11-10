import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

const POSICIONES: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
];

/**
 * Caja de «Filtrar por» (`HU14-V2`, `HU14-V4`): píldora que abre un panel con los campos del filtro,
 * proyectados como contenido. Con un valor aplicado, la píldora pasa a Cian suave con borde Marino,
 * muestra el valor y un «×» para quitarlo. El panel atrapa el foco; Escape o un clic fuera lo cierran
 * sin aplicar y el foco vuelve a la píldora. Enter dentro de un campo equivale a «Aplicar».
 *
 * El padre es dueño de los valores: escucha `aplicar` (leer los campos), `limpiar` (vaciar los
 * campos del panel), `descartar` (el panel se cerró sin aplicar: restaurar los campos) y `quitar`.
 */
@Component({
  selector: 'app-filtro-desplegable',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, MatButton, MatIcon],
  templateUrl: './filtro-desplegable.html',
  styleUrl: './filtro-desplegable.scss',
})
export class FiltroDesplegable {
  /** Nombre de la caja: «Precio», «Hora»… */
  readonly etiqueta = input.required<string>();
  /** Texto del valor aplicado («Precio: hasta $ 500.000»), o null si no hay filtro. */
  readonly valor = input<string | null>(null);

  /**
   * Valida los campos del panel al aplicar. Devuelve el mensaje de error (en español) o null si todo
   * está bien; con error, el panel sigue abierto y no se emite `aplicar`.
   */
  readonly validar = input<() => string | null>(() => null);

  readonly aplicar = output<void>();
  readonly limpiar = output<void>();
  readonly descartar = output<void>();
  readonly quitar = output<void>();

  protected readonly abierto = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly posiciones = POSICIONES;

  private readonly boton = viewChild.required<ElementRef<HTMLButtonElement>>('boton');

  protected alternar(): void {
    if (this.abierto()) {
      this.alCerrar();
    } else {
      this.error.set(null);
      this.abierto.set(true);
    }
  }

  protected enviar(evento: Event): void {
    evento.preventDefault();
    const mensaje = this.validar()();
    this.error.set(mensaje);
    if (mensaje !== null) {
      return;
    }
    this.aplicar.emit();
    this.abierto.set(false);
    this.enfocarBoton();
  }

  /** El panel se cerró sin aplicar (Escape, clic fuera o la propia píldora). */
  protected alCerrar(): void {
    if (this.abierto()) {
      this.abierto.set(false);
      this.descartar.emit();
      this.enfocarBoton();
    }
  }

  protected alClicFuera(evento: MouseEvent): void {
    // Un clic en la propia píldora lo maneja `alternar`.
    if (!this.boton().nativeElement.contains(evento.target as Node)) {
      this.alCerrar();
    }
  }

  protected alQuitar(): void {
    this.quitar.emit();
    this.enfocarBoton();
  }

  private enfocarBoton(): void {
    this.boton().nativeElement.focus();
  }
}
