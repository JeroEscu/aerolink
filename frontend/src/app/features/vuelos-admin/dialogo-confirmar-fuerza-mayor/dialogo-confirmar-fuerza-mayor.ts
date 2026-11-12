import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { PantallaFuerzaMayor } from '../../../core/modelos/fuerza-mayor';
import { pesosDeDigitos, ResumenLote } from '../fuerza-mayor/lote';

export interface DatosDialogoConfirmarFuerzaMayor {
  vuelo: PantallaFuerzaMayor['vuelo'];
  resumen: ResumenLote;
  /** Tiquetes pagados que se resuelven */
  tiquetes: number;
  reservasSinPagar: number;
  /** Ya recortado */
  motivo: string;
}

/** `a, b y c` */
function unir(partes: string[]): string {
  return partes.length <= 1
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/**
 * Confirmación final de la cancelación por fuerza mayor (`HU12-V6`). Repite el resumen y avisa que
 * no se puede deshacer. Devuelve `true` si se acepta; no se cierra con Esc ni con el velo (acción
 * sin vuelta atrás). El envío lo hace la página.
 */
@Component({
  selector: 'app-dialogo-confirmar-fuerza-mayor',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatIcon],
  templateUrl: './dialogo-confirmar-fuerza-mayor.html',
  styleUrl: './dialogo-confirmar-fuerza-mayor.scss',
})
export class DialogoConfirmarFuerzaMayor {
  protected readonly datos = inject<DatosDialogoConfirmarFuerzaMayor>(MAT_DIALOG_DATA);
  protected readonly vuelo = this.datos.vuelo;

  /** «150 reprogramados, 19 reubicados y 6 reintegrados» */
  protected readonly desglose = computed(() => {
    const r = this.datos.resumen;
    return unir(
      [
        r.reprogramados > 0 ? `${r.reprogramados} reprogramados` : '',
        r.reubicados > 0 ? `${r.reubicados} reubicados` : '',
        r.reintegrados > 0 ? `${r.reintegrados} reintegrados` : '',
      ].filter((p) => p !== ''),
    );
  });

  protected readonly total = computed(() => pesosDeDigitos(this.datos.resumen.totalReintegrado));

  protected tiquetes(n: number): string {
    return `${n} ${n === 1 ? 'tiquete pagado' : 'tiquetes pagados'}`;
  }

  protected reservas(n: number): string {
    return `${n} ${n === 1 ? 'reserva sin pagar' : 'reservas sin pagar'}`;
  }
}
