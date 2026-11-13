import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { MatError, MatFormField, MatPrefix, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { AbrirCalendario } from '../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { PrecioPromocion } from '../../compartido/precio-promocion/precio-promocion';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
import { InsigniaTipoVuelo } from '../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { fechaAIso } from '../../core/formularios/validadores';
import { Ciudad, VueloDestacado } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, RUTA_INICIO, RUTA_NOTICIAS, rutaFichaVuelo } from '../../core/rutas';
import { mostrarAvisosDeSesion } from '../../core/sesion/avisos-sesion';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../core/vuelos/horizonte';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';

export const MAX_PASAJEROS = 5;

/**
 * Inicio público (AP-V1): buscador compacto (con «Cualquier origen» y «Cualquier destino»), los 6 vuelos más recientes y enlaces a la búsqueda y a
 * las noticias. Es el mismo para todos los roles. El buscador lleva a `/vuelos` con sus parámetros
 * .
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
    MatError,
    MatFormField,
    MatIcon,
    MatIconButton,
    MatInput,
    MatPrefix,
    MatProgressBar,
    MatSuffix,
    AbrirCalendario,
    Aviso,
    ImagenVuelo,
    InsigniaTipoVuelo,
    PrecioPromocion,
    SelectorRuta,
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

  /** Primer y último día elegibles: hoy en Colombia y 365 días más (U13). */
  protected readonly rango = rangoFechasVuelo();
  protected readonly mensajeRango = mensajeFueraDeRango(this.rango.max);

  protected readonly formulario = new FormGroup({
    fecha: new FormControl<Date | null>(null),
  });
  /** Id de ciudad; vacío = «Cualquier origen» / «Cualquier destino». */
  protected readonly origen = signal('');
  protected readonly destino = signal('');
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

  protected borrarFecha(): void {
    this.formulario.controls.fecha.reset(null);
  }

  protected cambiarPasajeros(delta: number): void {
    this.pasajeros.update((n) => Math.min(MAX_PASAJEROS, Math.max(1, n + delta)));
  }

  /**
   * Lleva a `/vuelos` con los criterios en la URL. La fecha del inicio es un día exacto: viaja como
   * `fechaDesde` y `fechaHasta` iguales (Clarificación 3).
   */
  protected buscar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { fecha } = this.formulario.getRawValue();
    const queryParams: Record<string, string> = {};
    if (this.origen() !== '') {
      queryParams['origen'] = this.origen();
    }
    if (this.destino() !== '') {
      queryParams['destino'] = this.destino();
    }
    if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) {
      queryParams['fechaDesde'] = fechaAIso(fecha);
      queryParams['fechaHasta'] = queryParams['fechaDesde'];
    }
    queryParams['pasajeros'] = String(this.pasajeros());
    void this.router.navigate([RUTA_BUSCAR_VUELOS], { queryParams });
  }

  /** Estado de la navegación hacia la ficha: el inicio (U14). */
  protected readonly estadoFicha = { volverA: RUTA_INICIO };

  protected ficha(codigo: number): string {
    return rutaFichaVuelo(codigo);
  }
}
