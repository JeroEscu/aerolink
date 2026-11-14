import { Component, computed, DoCheck, input, model, viewChild } from '@angular/core';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatError, MatFormField } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect, MatSelectChange } from '@angular/material/select';
import { destinoValidoDeBusqueda, destinosDeBusqueda } from '../../core/vuelos/ciudades-por-tipo';
import { Ciudad } from '../../core/modelos/vuelo';

/**
 * Origen y destino de la búsqueda (HU-14). Con `conCualquiera` (por defecto, el flujo 2 de
 * `/vuelos`), ambas listas empiezan con «Cualquier origen» / «Cualquier destino» (valor vacío); sin
 * él (el inicio, flujo 1, U15) ambos son obligatorios y el campo vacío muestra un texto de
 * ayuda y, si hay `errorOrigen` / `errorDestino`, un mensaje de una línea. El destino solo ofrece
 * rutas válidas desde el origen (sin origen, todas las ciudades) y se vacía si el origen cambia a uno
 * desde el que ya no lo es. No tiene diseño propio: sus dos campos se reparten en la rejilla del
 * contenedor.
 */
@Component({
  selector: 'app-selector-ruta',
  imports: [MatError, MatFormField, MatIcon, MatSelect, MatOption],
  templateUrl: './selector-ruta.html',
  styleUrl: './selector-ruta.scss',
})
export class SelectorRuta implements DoCheck {
  readonly ciudades = input.required<Ciudad[]>();
  /** Prefijo de los ids de los campos, para tener varios selectores en una página. */
  readonly prefijo = input('ruta');
  /** Ofrece «Cualquier origen» y «Cualquier destino»; sin él, ambos campos son obligatorios. */
  readonly conCualquiera = input(true);
  /** Reserva una línea bajo cada campo para el mensaje, así la fila no se mueve al aparecer un error. */
  readonly espacioFijo = input(false);
  /** Mensaje de error bajo el origen o el destino; vacío si no hay. */
  readonly errorOrigen = input('');
  readonly errorDestino = input('');
  /** Id de la ciudad de origen; vacío = cualquiera (o sin elegir, sin `conCualquiera`). */
  readonly origen = model('');
  /** Id de la ciudad de destino; vacío = cualquiera (o sin elegir, sin `conCualquiera`). */
  readonly destino = model('');

  protected readonly destinos = computed(() =>
    destinosDeBusqueda(this.ciudades(), this.origen() || null),
  );

  /** `mat-select` no tiene control de formulario: el error lo decide el mensaje recibido. */
  protected readonly estadoErrorOrigen: ErrorStateMatcher = {
    isErrorState: () => this.errorOrigen() !== '',
  };
  protected readonly estadoErrorDestino: ErrorStateMatcher = {
    isErrorState: () => this.errorDestino() !== '',
  };

  private readonly listaOrigen = viewChild<MatSelect>('listaOrigen');
  private readonly listaDestino = viewChild<MatSelect>('listaDestino');

  /** Sin control de formulario, `mat-select` no repasa su estado de error: se le pide en cada revisión. */
  ngDoCheck(): void {
    this.listaOrigen()?.updateErrorState();
    this.listaDestino()?.updateErrorState();
  }

  protected elegirOrigen(cambio: MatSelectChange): void {
    const id = cambio.value as string;
    this.origen.set(id);
    if (
      this.destino() !== '' &&
      !destinoValidoDeBusqueda(this.ciudades(), id || null, this.destino())
    ) {
      this.destino.set('');
    }
  }

  protected elegirDestino(cambio: MatSelectChange): void {
    this.destino.set(cambio.value as string);
  }
}
