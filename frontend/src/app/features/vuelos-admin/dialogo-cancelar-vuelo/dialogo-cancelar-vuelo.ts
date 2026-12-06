import { Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { VueloCancelado, VueloDialogo } from '../../../core/modelos/vuelo';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';

export interface DatosDialogoCancelarVuelo {
  fila: VueloDialogo;
}

/** Resultado: el vuelo cancelado, o `recargar` si la lista quedó desactualizada. */
export type ResultadoCancelarVuelo = VueloCancelado | 'recargar';

/**
 * Diálogo «Cancelar vuelo» (HU11-V1): solo para un vuelo sin ventas. Envía la `version` de la fila;
 * los errores se muestran dentro del diálogo (409 por versión, ventas o estado, y red).
 */
@Component({
  selector: 'app-dialogo-cancelar-vuelo',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatProgressSpinner,
    Aviso,
  ],
  templateUrl: './dialogo-cancelar-vuelo.html',
  styleUrl: './dialogo-cancelar-vuelo.scss',
})
export class DialogoCancelarVuelo {
  protected readonly fila = inject<DatosDialogoCancelarVuelo>(MAT_DIALOG_DATA).fila;
  private readonly ref =
    inject<MatDialogRef<DialogoCancelarVuelo, ResultadoCancelarVuelo>>(MatDialogRef);
  private readonly api = inject(VuelosApiService);

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Tras un 409 la lista está desactualizada: la única salida es recargarla. */
  protected readonly debeRecargar = signal(false);
  protected readonly desactualizado = signal(false);

  protected async cancelar(): Promise<void> {
    this.error.set(null);
    this.enviando.set(true);
    try {
      const resultado = await this.api.cancelar(this.fila.codigo, this.fila.version);
      this.ref.close(resultado);
    } catch (err) {
      const codigo = codigoDeError(err);
      if (codigo === 'VUELO_MODIFICADO') {
        this.desactualizado.set(true);
        this.error.set('El vuelo cambió, recarga.');
        this.debeRecargar.set(true);
      } else if (codigo === 'VUELO_CON_VENTAS' || codigo === 'VUELO_NO_EDITABLE') {
        this.error.set(mensajeDeError(err));
        this.debeRecargar.set(true);
      } else {
        this.error.set(mensajeDeError(err));
      }
    } finally {
      this.enviando.set(false);
    }
  }

  protected recargar(): void {
    this.ref.close('recargar');
  }

  protected volver(): void {
    this.ref.close(this.debeRecargar() ? 'recargar' : undefined);
  }
}
