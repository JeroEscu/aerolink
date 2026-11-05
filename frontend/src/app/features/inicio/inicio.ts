import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { MatFormField, MatPrefix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { PrecioPromocion } from '../../compartido/precio-promocion/precio-promocion';
import { InsigniaTipoVuelo } from '../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { fechaAIso } from '../../core/formularios/validadores';
import { Ciudad, VueloDestacado } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, RUTA_NOTICIAS, rutaFichaVuelo } from '../../core/rutas';
import { mostrarAvisosDeSesion } from '../../core/sesion/avisos-sesion';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';

export const MAX_PASAJEROS = 5;

/**
 * Inicio público (AP-V1): buscador compacto, los 6 vuelos más recientes y enlaces a la búsqueda y a
 * las noticias. Es el mismo para todos los roles. El buscador lleva a `/vuelos` con sus parámetros
 * (la pantalla real llega en la feature 010).
 */
@Component({
  selector: 'app-inicio',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatFormField,
    MatIcon,
    MatIconButton,
    MatInput,
    MatOption,
    MatPrefix,
    MatProgressBar,
    MatSelect,
    Aviso,
    ImagenVuelo,
    InsigniaTipoVuelo,
    PrecioPromocion,
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './inicio.html',
  styleUrl: './inicio.scss',
})
export class Inicio {
  private readonly api = inject(VuelosApiService);
  private readonly router = inject(Router);

  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaNoticias = RUTA_NOTICIAS;
  protected readonly maxPasajeros = MAX_PASAJEROS;

  protected readonly formulario = new FormGroup({
    origen: new FormControl('', { nonNullable: true }),
    destino: new FormControl('', { nonNullable: true }),
    fecha: new FormControl<Date | null>(null),
  });
  protected readonly pasajeros = signal(1);

  protected readonly ciudades = signal<Ciudad[]>([]);
  protected readonly destacados = signal<VueloDestacado[] | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Tras crear la cuenta de cliente, aviso de una sola vez (HU-1.7).
    mostrarAvisosDeSesion();
    void this.cargar();
    this.api.ciudades().then(
      (lista) => this.ciudades.set(lista),
      () => undefined, // Sin catálogo, el buscador queda vacío; los destacados funcionan igual.
    );
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      this.destacados.set(await this.api.destacados());
    } catch (err) {
      this.error.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiarPasajeros(delta: number): void {
    this.pasajeros.update((n) => Math.min(MAX_PASAJEROS, Math.max(1, n + delta)));
  }

  /** Lleva a `/vuelos` con los criterios elegidos en la URL (`origen`, `destino`, `fecha`, `pasajeros`). */
  protected buscar(): void {
    const { origen, destino, fecha } = this.formulario.getRawValue();
    const queryParams: Record<string, string> = {};
    if (origen !== '') {
      queryParams['origen'] = origen;
    }
    if (destino !== '') {
      queryParams['destino'] = destino;
    }
    if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) {
      queryParams['fecha'] = fechaAIso(fecha);
    }
    queryParams['pasajeros'] = String(this.pasajeros());
    void this.router.navigate([RUTA_BUSCAR_VUELOS], { queryParams });
  }

  protected ficha(codigo: number): string {
    return rutaFichaVuelo(codigo);
  }
}
