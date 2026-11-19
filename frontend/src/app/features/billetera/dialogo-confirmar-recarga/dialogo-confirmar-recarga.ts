import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { datoTarjeta, pesosDeCadena, Tarjeta } from '../../../core/modelos/billetera';
import { formatoPesos } from '../../../core/modelos/vuelo';

export interface DatosDialogoConfirmarRecarga {
  tarjeta: Tarjeta;
  monto: number;
}

/**
 * Diálogo «Confirmar recarga» (`HU21-V2`): repite la tarjeta, el monto, el saldo actual y el saldo
 * resultante. Se cierra con `true` si se confirma; con «Cancelar» o Esc se cierra sin resultado y
 * la página no envía nada (A21.2). El foco inicial va en «Cancelar».
 */
@Component({
  selector: 'app-dialogo-confirmar-recarga',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatIcon],
  templateUrl: './dialogo-confirmar-recarga.html',
  styleUrl: './dialogo-confirmar-recarga.scss',
})
export class DialogoConfirmarRecarga {
  private readonly datos = inject<DatosDialogoConfirmarRecarga>(MAT_DIALOG_DATA);

  protected readonly tarjeta = datoTarjeta(this.datos.tarjeta);
  protected readonly monto = formatoPesos(this.datos.monto);
  protected readonly saldoActual = pesosDeCadena(this.datos.tarjeta.saldo);
  protected readonly saldoResultante = formatoPesos(
    Number(this.datos.tarjeta.saldo) + this.datos.monto,
  );
}
