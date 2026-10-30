import { Component, computed, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SesionService } from '../../core/sesion/sesion.service';
import { opcionesDeMenu } from '../opciones-menu';

/** Barra inferior de móvil (menos de 600 px): icono y etiqueta de cada opción del rol (`AP-V4`). */
@Component({
  selector: 'app-barra-inferior',
  imports: [MatIcon, RouterLink, RouterLinkActive],
  templateUrl: './barra-inferior.html',
  styleUrl: './barra-inferior.scss',
})
export class BarraInferior {
  private readonly sesion = inject(SesionService);
  protected readonly opciones = computed(() =>
    opcionesDeMenu(this.sesion.rol(), this.sesion.pendiente()),
  );
}
