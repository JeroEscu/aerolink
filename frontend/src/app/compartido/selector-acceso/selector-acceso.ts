import { Component, inject, input } from '@angular/core';
import {
  MatButtonToggle,
  MatButtonToggleChange,
  MatButtonToggleGroup,
} from '@angular/material/button-toggle';
import { Router } from '@angular/router';
import { RUTA_INICIAR_SESION, RUTA_REGISTRO } from '../../core/rutas';

export type OpcionAcceso = 'iniciar-sesion' | 'registro';

/** Selector «Iniciar sesión / Registrarse»: navega entre las dos rutas. */
@Component({
  selector: 'app-selector-acceso',
  imports: [MatButtonToggleGroup, MatButtonToggle],
  templateUrl: './selector-acceso.html',
  styleUrl: './selector-acceso.scss',
})
export class SelectorAcceso {
  private readonly router = inject(Router);

  readonly seleccion = input.required<OpcionAcceso>();

  protected cambiar(evento: MatButtonToggleChange): void {
    const destino = evento.value === 'registro' ? RUTA_REGISTRO : RUTA_INICIAR_SESION;
    void this.router.navigateByUrl(destino);
  }
}
