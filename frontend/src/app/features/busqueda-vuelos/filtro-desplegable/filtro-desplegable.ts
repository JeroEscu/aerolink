import { CdkTrapFocus } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { map } from 'rxjs';

const POSICIONES: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
];

/**
 * Caja de «Filtrar por»: píldora que abre un panel con los campos del filtro,
 * proyectados como contenido. Con un valor aplicado, la píldora pasa a Cian suave con borde Marino,
 * muestra el valor y un «×» para quitarlo. El panel atrapa el foco; Escape o un clic fuera lo cierran
 * sin aplicar y el foco vuelve a la píldora. Bajo 600 px la píldora se oculta: el panel se ancla a
 * `origenMovil` (el botón «Filtrar por» del padre), se abre con `abrir()` y el foco vuelve a ese botón. Enter dentro de un campo equivale a «Aplicar».
 *
 * El padre es dueño de los valores: escucha `aplicar` (leer los campos), `limpiar` (vaciar los
 * campos del panel), `descartar` (el panel se cerró sin aplicar: restaurar los campos) y `quitar`.
 */
@Component({
  selector: 'app-filtro-desplegable',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, MatButton, MatIcon],
  templateUrl: './filtro-desplegable.html',
  styleUrl: './filtro-desplegable.scss',
  host: { '[class.filtro-host--oculto]': 'oculta()' },
})
export class FiltroDesplegable {
  /** Nombre de la caja: «Precio», «Hora»… */
  readonly etiqueta = input.required<string>();
  /** Texto del valor aplicado («Precio: hasta $500.000»), o null si no hay filtro. */
  readonly valor = input<string | null>(null);

  /**
   * Valida los campos del panel al aplicar. Devuelve el mensaje de error (en español) o null si todo
   * está bien; con error, el panel sigue abierto y no se emite `aplicar`.
   */
  readonly validar = input<() => string | null>(() => null);

  /** Bajo 600 px el panel se ancla a este origen (el botón «Filtrar por»), porque la píldora se oculta. */
  readonly origenMovil = input<CdkOverlayOrigin | null>(null);

  readonly aplicar = output<void>();
  readonly limpiar = output<void>();
  readonly descartar = output<void>();
  readonly quitar = output<void>();

  protected readonly abierto = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly posiciones = POSICIONES;

  private readonly boton = viewChild.required<ElementRef<HTMLButtonElement>>('boton');
  private readonly origenPildora = viewChild.required('boton', { read: CdkOverlayOrigin });
  private readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599px)')
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  /** Bajo 600 px, con un botón «Filtrar por» que lo abre, la píldora no se ve. */
  protected readonly oculta = computed(() => this.movil() && this.origenMovil() !== null);

  /** El elemento al que se ancla el panel: la píldora, o el botón «Filtrar por» en móvil. */
  protected readonly origenPanel = computed(() => {
    const movil = this.origenMovil();
    return this.movil() && movil !== null ? movil : this.origenPildora();
  });

  /** Abre el panel (lo usa el menú «Filtrar por» de móvil). */
  abrir(): void {
    if (!this.abierto()) {
      this.error.set(null);
      this.abierto.set(true);
    }
  }

  protected alternar(): void {
    if (this.abierto()) {
      this.alCerrar();
    } else {
      this.abrir();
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
    const objetivo = evento.target as Node;
    const origenMovil = this.origenMovil()?.elementRef.nativeElement;
    if (!this.boton().nativeElement.contains(objetivo) && !origenMovil?.contains(objetivo)) {
      this.alCerrar();
    }
  }

  protected alQuitar(): void {
    this.quitar.emit();
    this.enfocarBoton();
  }

  private enfocarBoton(): void {
    const origen = this.origenPanel().elementRef.nativeElement as HTMLElement;
    origen.focus();
  }
}
