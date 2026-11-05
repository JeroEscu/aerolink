import { Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Aviso } from '../../../compartido/aviso/aviso';
import { AvisoProximaIteracion } from '../../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { mensajeDeError } from '../../../core/errores/error-api';
import { FilaVuelo, VentasVuelo } from '../../../core/modelos/vuelo';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';

export interface DatosDialogoFuerzaMayor {
  fila: FilaVuelo;
}

/**
 * Diálogo «Cancelar por fuerza mayor» (HU11-V2) de un vuelo con ventas. Muestra los conteos de
 * `GET :codigo/ventas`. Provisional (Clarificación 5): la acción llega en la siguiente iteración,
 * por eso el botón está inactivo y se avisa.
 */
@Component({
  selector: 'app-dialogo-fuerza-mayor',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatProgressBar,
    Aviso,
    AvisoProximaIteracion,
  ],
  templateUrl: './dialogo-fuerza-mayor.html',
  styleUrl: './dialogo-fuerza-mayor.scss',
})
export class DialogoFuerzaMayor {
  protected readonly fila = inject<DatosDialogoFuerzaMayor>(MAT_DIALOG_DATA).fila;
  private readonly api = inject(VuelosApiService);

  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly ventas = signal<VentasVuelo | null>(null);

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      this.ventas.set(await this.api.ventas(this.fila.codigo));
    } catch (err) {
      this.error.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected tiquetes(n: number): string {
    return `${n} ${n === 1 ? 'tiquete pagado' : 'tiquetes pagados'}`;
  }

  protected reservas(n: number): string {
    return `${n} ${n === 1 ? 'reserva sin pagar' : 'reservas sin pagar'}`;
  }
}
