import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
  errorDeImagen,
  mensajeDeErrores,
  TAMANO_MAXIMO_IMAGEN,
} from '../../core/formularios/validadores';

/**
 * «1,2 MB», «340 KB». Un archivo apenas mayor que el máximo muestra más decimales («2,001 MB») para
 * que el tamaño explique el rechazo.
 */
export function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    const decimales = bytes > TAMANO_MAXIMO_IMAGEN && Math.round(mb * 10) / 10 <= 2 ? 3 : 1;
    return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: decimales }).format(mb)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Imagen ya guardada del vuelo, para mostrarla al editar. */
export interface ImagenActual {
  url: string;
  nombre: string;
}

/**
 * Selector de la imagen opcional del vuelo (HU09-V1 a V3): caja punteada vacía, vista previa con
 * «Cambiar imagen» y «Usar la predeterminada», y estado de error con el archivo rechazado y «Elegir otra». Valida
 * formato y tamaño solo para dar respuesta inmediata; el servidor valida siempre y su error (400 o
 * 413) llega por los errores del control.
 */
@Component({
  selector: 'app-selector-imagen-vuelo',
  imports: [MatButton, MatIcon, NgTemplateOutlet],
  templateUrl: './selector-imagen-vuelo.html',
  styleUrl: './selector-imagen-vuelo.scss',
})
export class SelectorImagenVuelo {
  readonly control = input.required<FormControl<File | null>>();
  readonly idCampo = input.required<string>();
  /** Edición (HU-10): la imagen guardada, la propia, con «Cambiar imagen» y «Usar la predeterminada». Sin ella se muestra la predeterminada. */
  readonly imagenActual = input<ImagenActual | null>(null);
  /** Imagen predeterminada del destino (o la genérica) que se muestra mientras no haya otra (E4). */
  readonly urlPredeterminada = input<string | null>(null);
  /** Nota bajo la imagen predeterminada (por ejemplo, antes de elegir el destino). */
  readonly notaPredeterminada = input<string | null>(null);
  /** Emite `true` cuando se quita la imagen actual. */
  readonly quitada = output<boolean>();
  protected readonly actualQuitada = signal(false);

  private readonly injector = inject(Injector);
  private readonly botonElegir = viewChild('elegir', { read: ElementRef<HTMLElement> });

  protected readonly vista = signal<string | null>(null);
  protected readonly errorLocal = signal<string | null>(null);
  /** Archivo que se rechazó en el navegador, para nombrarlo en el estado de error. */
  protected readonly rechazado = signal<File | null>(null);
  protected readonly aviso = signal('');

  /** Cambia con cada evento del control: el error del servidor se pone sin pasar por el DOM. */
  private readonly version = signal(0);

  /** Controles que ya llevan el validador del rechazo local (se instala una sola vez por control). */
  private readonly instalados = new WeakSet<FormControl<File | null>>();

  constructor() {
    // El rechazo local vive también en el control: así invalida el formulario y el envío no sale.
    effect(() => {
      const control = this.control();
      if (!this.instalados.has(control)) {
        this.instalados.add(control);
        control.addValidators(() => {
          const mensaje = this.errorLocal();
          return mensaje === null ? null : { imagen: { mensaje } };
        });
        control.updateValueAndValidity({ emitEvent: false });
      }
    });
    effect((alLimpiar) => {
      const suscripcion = this.control().events.subscribe(() => this.version.update((n) => n + 1));
      alLimpiar(() => suscripcion.unsubscribe());
    });
    // Si el formulario se reinicia desde fuera, la vista previa se libera.
    effect(() => {
      this.version();
      if (this.control().value === null && this.vista() !== null) {
        this.liberarVista();
      }
    });
    inject(DestroyRef).onDestroy(() => this.liberarVista());
  }

  /** La imagen guardada se muestra mientras no haya archivo nuevo ni error y no se haya quitado. */
  protected actualVisible(): boolean {
    return this.imagenActual() !== null && !this.actualQuitada();
  }

  protected archivo(): File | null {
    this.version();
    return this.control().value;
  }

  /** El archivo que se nombra en pantalla: el elegido o el rechazado en el navegador. */
  protected archivoMostrado(): File | null {
    return this.archivo() ?? this.rechazado();
  }

  protected mensaje(): string | null {
    this.version();
    return this.errorLocal() ?? mensajeDeErrores(this.control().errors);
  }

  protected tamano(archivo: File): string {
    return tamanoLegible(archivo.size);
  }

  protected elegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    // Se vacía para poder elegir de nuevo el mismo archivo.
    entrada.value = '';
    if (archivo === null) {
      return;
    }
    this.liberarVista();
    this.aviso.set('');
    const error = errorDeImagen(archivo);
    if (error !== null) {
      this.rechazado.set(archivo);
      // El mensaje se fija antes de vaciar el control para que su validación ya lo vea.
      this.errorLocal.set(
        `El archivo «${archivo.name}» no se puede usar: debe ser JPG, PNG o WebP y pesar máximo 2 MB.`,
      );
      this.control().setValue(null);
      this.control().markAsTouched();
      this.enfocarBoton();
      return;
    }
    this.errorLocal.set(null);
    this.rechazado.set(null);
    this.control().setValue(archivo);
    this.control().markAsTouched();
    this.vista.set(URL.createObjectURL(archivo));
    this.enfocarBoton();
  }

  /** El botón que abrió el selector desaparece al cambiar de estado: el foco pasa al nuevo botón. */
  private enfocarBoton(): void {
    afterNextRender(() => this.botonElegir()?.nativeElement.focus(), { injector: this.injector });
  }

  /**
   * «Usar la predeterminada» (un solo botón, 021): descarta el archivo elegido y, si hay una propia
   * guardada, también la quita (se borra al guardar).
   */
  protected usarPredeterminada(): void {
    this.liberarVista();
    this.errorLocal.set(null);
    this.rechazado.set(null);
    this.control().setValue(null);
    if (this.actualVisible()) {
      this.actualQuitada.set(true);
      this.quitada.emit(true);
    }
    this.aviso.set('Se usará la imagen predeterminada.');
    // El botón desaparece: el foco pasa a «Cambiar imagen» para no caer en <body>.
    afterNextRender(() => this.botonElegir()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Lleva el foco al botón de la imagen (p. ej. cuando el servidor la rechaza). */
  enfocar(): void {
    this.botonElegir()?.nativeElement.focus();
  }

  private liberarVista(): void {
    const url = this.vista();
    if (url !== null) {
      URL.revokeObjectURL(url);
      this.vista.set(null);
    }
  }
}
