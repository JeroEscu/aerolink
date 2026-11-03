import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { RUTA_INICIO } from '../../core/rutas';

/**
 * `/vuelos` provisional hasta la feature 010 (Clarificación 6): todos los enlaces a la búsqueda
 * llegan aquí, con sus parámetros en la URL, que se ignoran.
 */
@Component({
  selector: 'app-busqueda-provisional',
  imports: [MatButton, RouterLink, AvisoProximaIteracion],
  templateUrl: './busqueda-provisional.html',
})
export class BusquedaProvisional {
  protected readonly rutaInicio = RUTA_INICIO;
}
