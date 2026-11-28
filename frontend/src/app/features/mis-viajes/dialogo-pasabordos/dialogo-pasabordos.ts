import { Component, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { nombrePasabordo } from '../../../core/check-in/descargar-archivo';
import { CompraLista, PasabordoCompra } from '../../../core/modelos/reserva';
import { BotonPasabordo } from '../../check-in/boton-pasabordo/boton-pasabordo';
import { ChipSilla } from '../../check-in/chip-silla/chip-silla';

interface FilaPasabordo {
  pasabordo: PasabordoCompra;
  descarga: () => Promise<Blob>;
  nombreArchivo: string;
}

/**
 * Descargar los pasabordos de una compra (`HU23-V13`): un «Descargar pasabordo» por cada viajero con
 * el check-in confirmado, con su silla. El comprador los pide con su sesión.
 */
@Component({
  selector: 'app-dialogo-pasabordos',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    BotonPasabordo,
    ChipSilla,
  ],
  templateUrl: './dialogo-pasabordos.html',
  styleUrl: './dialogo-pasabordos.scss',
})
export class DialogoPasabordos {
  protected readonly compra = inject<CompraLista>(MAT_DIALOG_DATA);
  private readonly api = inject(CheckInApiService);

  protected readonly filas: FilaPasabordo[] = this.compra.checkin.pasabordos.map((pasabordo) => ({
    pasabordo,
    descarga: () => this.api.descargarPasabordoComprador(this.compra.id, pasabordo.idTiquete),
    nombreArchivo: nombrePasabordo(this.compra.codigo, pasabordo.silla),
  }));

  protected readonly resumenVuelo = `Vuelo ${this.compra.vuelo.codigo} · ${this.compra.vuelo.origen} → ${this.compra.vuelo.destino} · ${this.compra.vuelo.salida.fecha} · ${this.compra.vuelo.salida.hora}`;
}
