import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { InsigniaTipoVuelo } from '../../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { ResumenCheckin } from '../../../core/check-in/check-in.modelos';
import { TEXTO_CLASE } from '../../../core/modelos/reserva';
import { formatoDuracion } from '../../../core/modelos/vuelo';

/**
 * Resumen del vuelo del check-in (`HU23-V3`): código, tipo y clase, ruta, salida y llegada con su
 * zona y el código de reserva. Solo presenta; no pide nada.
 */
@Component({
  selector: 'app-resumen-vuelo-checkin',
  imports: [InsigniaTipoVuelo, MatIcon],
  templateUrl: './resumen-vuelo.html',
  styleUrl: './resumen-vuelo.scss',
})
export class ResumenVueloCheckin {
  readonly resumen = input.required<ResumenCheckin>();

  protected readonly clase = computed(() => TEXTO_CLASE[this.resumen().reserva.clase]);
  protected readonly duracion = computed(() =>
    formatoDuracion(this.resumen().vuelo.duracionMinutos),
  );
}
