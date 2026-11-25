import { Component, computed, effect, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatPrefix, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  FiltrosAplicados,
} from '../../../core/modelos/busqueda';
import { formatoPesos } from '../../../core/modelos/vuelo';
import { FiltroDesplegable } from '../filtro-desplegable/filtro-desplegable';

type CajaFiltro = 'hora' | 'precio' | 'clase' | 'tipo' | 'duracion' | 'codigo';

const ENTERO = /^\d{1,15}$/;

function enteroODefecto(texto: string): number | null {
  return ENTERO.test(texto.trim()) ? Number(texto.trim()) : null;
}

/** Resumen de la caja «Precio»: «desde $X», «hasta $Y» o «$X a $Y». */
function textoPrecio(minimo: number | null, maximo: number | null): string | null {
  if (minimo !== null && maximo !== null) {
    return `Precio: ${formatoPesos(minimo)} a ${formatoPesos(maximo)}`;
  }
  if (minimo !== null) {
    return `Precio: desde ${formatoPesos(minimo)}`;
  }
  return maximo === null ? null : `Precio: hasta ${formatoPesos(maximo)}`;
}

/**
 * «Filtrar por» de la búsqueda (`HU14-V2`, `HU14-V4`): las cajas de hora, precio, clase, duración y,
 * si `conTipo`, tipo de vuelo y, si `conCodigo`, código del vuelo, y «Limpiar filtros». Cada caja tiene su borrador;
 * `criterios` (lo que hay en la URL) los restaura cada vez que cambia. Al aplicar o quitar una caja
 * emite `aplicar` con todos los filtros juntos; el padre decide qué hacer con ellos. «Limpiar
 * filtros» emite `limpiarTodo`: qué se quita lo decide el padre (Clarificación 8 de la 013).
 */
@Component({
  selector: 'app-filtros-busqueda',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatFormField,
    MatInput,
    MatPrefix,
    MatRadioButton,
    MatRadioGroup,
    MatSuffix,
    FiltroDesplegable,
  ],
  templateUrl: './filtros-busqueda.html',
  styleUrl: './filtros-busqueda.scss',
})
export class FiltrosBusqueda {
  /** Criterios de la URL: de ahí salen los valores aplicados. */
  readonly criterios = input.required<CriteriosBusqueda>();
  /** Muestra la caja «Código del vuelo» (no en el flujo 1 ni en el regreso). */
  readonly conCodigo = input(true);
  /** Muestra la caja «Tipo de vuelo» (no en el flujo 1 ni en el regreso). */
  readonly conTipo = input(true);

  readonly aplicar = output<FiltrosAplicados>();
  readonly limpiarTodo = output<void>();

  /** Borrador de cada panel. */
  protected readonly filtros = new FormGroup({
    horaDesde: new FormControl('', { nonNullable: true }),
    horaHasta: new FormControl('', { nonNullable: true }),
    precioMinimo: new FormControl('', { nonNullable: true }),
    precioMaximo: new FormControl('', { nonNullable: true }),
    clase: new FormControl('', { nonNullable: true }),
    tipo: new FormControl('', { nonNullable: true }),
    duracion: new FormControl('', { nonNullable: true }),
    codigo: new FormControl('', { nonNullable: true }),
  });

  protected readonly etiquetas = computed<Record<CajaFiltro, string | null>>(() => {
    const c = this.criterios();
    let hora: string | null = null;
    if (c.horaDesde !== '' && c.horaHasta !== '') {
      hora = `Hora: ${c.horaDesde}–${c.horaHasta}`;
    } else if (c.horaDesde !== '') {
      hora = `Hora: desde ${c.horaDesde}`;
    } else if (c.horaHasta !== '') {
      hora = `Hora: hasta ${c.horaHasta}`;
    }
    return {
      hora,
      precio: textoPrecio(c.precioMinimo, c.precioMaximo),
      clase: c.clase === null ? null : `Clase: ${c.clase === 'PRIMERA' ? 'Primera' : 'Económica'}`,
      tipo:
        c.tipo === null ? null : `Tipo: ${c.tipo === 'NACIONAL' ? 'Nacional' : 'Internacional'}`,
      duracion: c.duracionMaxima === null ? null : `Duración: hasta ${c.duracionMaxima} h`,
      codigo: c.codigo === null ? null : `Código: ${c.codigo}`,
    };
  });

  constructor() {
    // Cada cambio de la URL deja los borradores con lo aplicado.
    effect(() => {
      const c = this.criterios();
      for (const caja of ['hora', 'precio', 'clase', 'tipo', 'duracion', 'codigo'] as const) {
        this.restaurar(caja, c);
      }
    });
  }

  /** Deja los campos de una caja con lo que hay en `c`. */
  private restaurar(caja: CajaFiltro, c: CriteriosBusqueda): void {
    const f = this.filtros.controls;
    switch (caja) {
      case 'hora':
        f.horaDesde.setValue(c.horaDesde);
        f.horaHasta.setValue(c.horaHasta);
        break;
      case 'precio':
        f.precioMinimo.setValue(c.precioMinimo === null ? '' : String(c.precioMinimo));
        f.precioMaximo.setValue(c.precioMaximo === null ? '' : String(c.precioMaximo));
        break;
      case 'clase':
        f.clase.setValue(c.clase ?? '');
        break;
      case 'tipo':
        f.tipo.setValue(c.tipo ?? '');
        break;
      case 'duracion':
        f.duracion.setValue(c.duracionMaxima === null ? '' : String(c.duracionMaxima));
        break;
      case 'codigo':
        f.codigo.setValue(c.codigo === null ? '' : String(c.codigo));
        break;
    }
  }

  /** El panel se cerró sin aplicar: la caja vuelve a lo aplicado. */
  protected descartar(caja: CajaFiltro): void {
    this.restaurar(caja, this.criterios());
  }

  protected limpiarCaja(caja: CajaFiltro): void {
    this.restaurar(caja, CRITERIOS_VACIOS);
  }

  /** Los filtros según los borradores de todas las cajas. */
  private valores(): FiltrosAplicados {
    const f = this.filtros.getRawValue();
    return {
      horaDesde: f.horaDesde,
      horaHasta: f.horaHasta,
      precioMinimo: enteroODefecto(f.precioMinimo),
      precioMaximo: enteroODefecto(f.precioMaximo),
      clase: f.clase === 'ECONOMICA' || f.clase === 'PRIMERA' ? f.clase : null,
      tipo: this.conTipo() && (f.tipo === 'NACIONAL' || f.tipo === 'INTERNACIONAL') ? f.tipo : null,
      duracionMaxima: enteroODefecto(f.duracion),
      codigo: this.conCodigo() ? enteroODefecto(f.codigo) : null,
    };
  }

  protected aplicarCaja(): void {
    this.aplicar.emit(this.valores());
  }

  protected quitarCaja(caja: CajaFiltro): void {
    this.limpiarCaja(caja);
    this.aplicarCaja();
  }

  // ---------------------------------------------------------------- Validación de las cajas

  protected readonly validarHora = (): string | null => {
    const { horaDesde, horaHasta } = this.filtros.getRawValue();
    return horaDesde !== '' && horaHasta !== '' && horaHasta < horaDesde
      ? 'La hora final no puede ser anterior a la inicial.'
      : null;
  };

  protected readonly validarPrecio = (): string | null => {
    const { precioMinimo, precioMaximo } = this.filtros.getRawValue();
    const errorMinimo = this.validarEntero(
      precioMinimo,
      1,
      99_999_999,
      'Escribe el precio mínimo como un número entero de 1 a 99.999.999.',
    );
    if (errorMinimo !== null) {
      return errorMinimo;
    }
    const errorMaximo = this.validarEntero(
      precioMaximo,
      1,
      99_999_999,
      'Escribe el precio máximo como un número entero de 1 a 99.999.999.',
    );
    if (errorMaximo !== null) {
      return errorMaximo;
    }
    const minimo = enteroODefecto(precioMinimo);
    const maximo = enteroODefecto(precioMaximo);
    return minimo !== null && maximo !== null && minimo > maximo
      ? 'El precio mínimo no puede ser mayor que el máximo.'
      : null;
  };

  protected readonly validarDuracion = (): string | null =>
    this.validarEntero(
      this.filtros.controls.duracion.value,
      1,
      24,
      'La duración máxima es un número entero de horas, de 1 a 24.',
    );

  protected readonly validarCodigo = (): string | null =>
    this.validarEntero(
      this.filtros.controls.codigo.value,
      1,
      999_999_999,
      'El código del vuelo es un número entero positivo.',
    );

  private validarEntero(
    texto: string,
    minimo: number,
    maximo: number,
    mensaje: string,
  ): string | null {
    if (texto.trim() === '') {
      return null;
    }
    const n = enteroODefecto(texto);
    return n !== null && n >= minimo && n <= maximo ? null : mensaje;
  }
}
