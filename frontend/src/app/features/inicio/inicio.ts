import { Component, inject } from '@angular/core';
import { MatAnchor } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { RUTA_INICIAR_SESION, RUTA_REGISTRO } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';

@Component({
  imports: [MatAnchor, RouterLink],
  selector: 'app-inicio',
  styleUrl: './inicio.scss',
  templateUrl: './inicio.html',
})
export class Inicio {
  protected readonly sesion = inject(SesionService);
  protected readonly rutaRegistro = RUTA_REGISTRO;
  protected readonly rutaIniciarSesion = RUTA_INICIAR_SESION;
}
