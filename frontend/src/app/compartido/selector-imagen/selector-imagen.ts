import {
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { errorDeImagen, mensajeDeErrores } from '../../core/formularios/validadores';

/**
 * Selector de foto de perfil opcional: botón «Subir imagen», vista previa, «Quitar» y el error
 * (formato o tamaño del lado del navegador, o el del servidor en el control). JPG, PNG o WebP, 2 MB.
 */
@Component({
  selector: 'app-selector-imagen',
  imports: [MatButton, MatIconButton, MatIcon],
  templateUrl: './selector-imagen.html',
  styleUrl: './selector-imagen.scss',
})
export class SelectorImagen {
  readonly control = input.required<FormControl<File | null>>();
  readonly idCampo = input.required<string>();
  readonly etiqueta = input('Imagen de perfil (opcional)');

  private readonly botonSubir = viewChild.required('subir', { read: ElementRef<HTMLElement> });

  protected readonly vista = signal<string | null>(null);
  protected readonly errorLocal = signal<string | null>(null);
  protected readonly fotoQuitada = signal(false);

  /** Cambia con cada evento del control: el error del servidor se pone sin pasar por un evento del DOM. */
  private readonly version = signal(0);

  constructor() {
    effect((alLimpiar) => {
      const suscripcion = this.control().events.subscribe(() => this.version.update((n) => n + 1));
      alLimpiar(() => suscripcion.unsubscribe());
    });
    inject(DestroyRef).onDestroy(() => this.liberarVista());
  }

  protected mensaje(): string | null {
    this.version();
    return this.errorLocal() ?? mensajeDeErrores(this.control().errors);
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
    const error = errorDeImagen(archivo);
    if (error !== null) {
      this.control().setValue(null);
      this.errorLocal.set(error);
      return;
    }
    this.errorLocal.set(null);
    this.fotoQuitada.set(false);
    this.control().setValue(archivo);
    this.vista.set(URL.createObjectURL(archivo));
  }

  protected quitar(): void {
    this.liberarVista();
    this.errorLocal.set(null);
    this.control().setValue(null);
    this.fotoQuitada.set(true);
    // «Quitar» desaparece: el foco pasa a «Subir» para no caer en <body>.
    this.botonSubir().nativeElement.focus();
  }

  private liberarVista(): void {
    const url = this.vista();
    if (url !== null) {
      URL.revokeObjectURL(url);
      this.vista.set(null);
    }
  }
}
