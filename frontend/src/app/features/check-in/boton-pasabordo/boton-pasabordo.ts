import { Component, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { descargarArchivo } from '../../../core/check-in/descargar-archivo';
import { mensajeDeError } from '../../../core/errores/error-api';

let contador = 0;

/**
 * «Descargar pasabordo» de un viajero (`HU23-V3`, `V7`, `V13`, `V14`): pide el PDF con la función
 * que le da quien lo usa (con el token del check-in o con la sesión del comprador), lo entrega como
 * descarga y, si falla, dice por qué junto al botón. El botón se bloquea con spinner mientras baja.
 */
@Component({
  selector: 'app-boton-pasabordo',
  imports: [MatButton, MatIcon, MatProgressSpinner],
  templateUrl: './boton-pasabordo.html',
  styleUrl: './boton-pasabordo.scss',
})
export class BotonPasabordo {
  /** Pide el PDF; se llama en cada pulsación (el token puede haber cambiado) */
  readonly descarga = input.required<() => Promise<Blob>>();
  readonly nombreArchivo = input.required<string>();
  /** Nombre accesible: «Descargar pasabordo de Camila Restrepo Gil» */
  readonly nombreViajero = input.required<string>();

  protected readonly idError = `pasabordo-error-${++contador}`;
  protected readonly descargando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async descargar(): Promise<void> {
    if (this.descargando()) {
      return;
    }
    this.descargando.set(true);
    this.error.set(null);
    try {
      descargarArchivo(await this.descarga()(), this.nombreArchivo());
    } catch (err) {
      this.error.set(mensajeDeError(err));
    } finally {
      this.descargando.set(false);
    }
  }
}
