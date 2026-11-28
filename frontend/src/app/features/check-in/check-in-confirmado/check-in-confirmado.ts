import { Component, inject } from '@angular/core';
import { Aviso } from '../../../compartido/aviso/aviso';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { ViajeroCheckin } from '../../../core/check-in/check-in.modelos';
import { nombrePasabordo } from '../../../core/check-in/descargar-archivo';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { EstadoCheckinViajero } from '../estado-checkin-viajero/estado-checkin-viajero';

interface FilaConfirmada {
  viajero: ViajeroCheckin;
  descarga: () => Promise<Blob>;
  nombreArchivo: string;
}

/**
 * Check-in confirmado (`HU23-V7`): aviso de que cada pasabordo salió al correo indicado y, por
 * viajero, «Check-in hecho», su silla y «Descargar pasabordo» (con el token vigente). En el rápido,
 * la línea de que después se recupera desde ese correo.
 */
@Component({
  selector: 'app-check-in-confirmado',
  imports: [Aviso, EstadoCheckinViajero],
  templateUrl: './check-in-confirmado.html',
  styleUrl: './check-in-confirmado.scss',
})
export class CheckInConfirmado {
  private readonly api = inject(CheckInApiService);
  private readonly estado = inject(EstadoCheckin);

  protected readonly esRapido = this.estado.resumen()?.modalidad === 'RAPIDO';
  protected readonly filas: FilaConfirmada[];

  constructor() {
    const codigo = this.estado.resumen()?.reserva.codigo ?? '';
    this.filas = this.estado
      .viajeros()
      .filter((v) => v.estado === 'HECHO')
      .map((viajero) => ({
        viajero,
        descarga: () => this.api.descargarPasabordo(this.estado.token() ?? '', viajero.idTiquete),
        nombreArchivo: nombrePasabordo(codigo, viajero.silla),
      }));
  }
}
