import { Component, computed, input } from '@angular/core';
import { MatAnchor } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { RUTA_RECOMENDACIONES } from '../../core/rutas';
import { Aviso } from '../aviso/aviso';

/** `NUEVAS`: hay una recomendación sin ver; `REVISAR`: hay recomendaciones, pero ya vistas. */
export type VarianteAvisoRecomendaciones = 'NUEVAS' | 'REVISAR';

/**
 * Aviso de recomendaciones (`HU27-V1`, `HU27-V2`): aviso en línea de Información con «Ver
 * recomendaciones» (secundario) hacia `/recomendaciones`. Con `NUEVAS` dice «¡Tienes
 * recomendaciones nuevas!»; con `REVISAR`, «Revisa las recomendaciones hechas para ti». Quien lo
 * usa decide cuándo mostrarlo.
 */
@Component({
  selector: 'app-aviso-recomendaciones',
  imports: [RouterLink, MatAnchor, MatIcon, Aviso],
  templateUrl: './aviso-recomendaciones.html',
  styleUrl: './aviso-recomendaciones.scss',
})
export class AvisoRecomendaciones {
  readonly variante = input<VarianteAvisoRecomendaciones>('NUEVAS');

  protected readonly ruta = RUTA_RECOMENDACIONES;
  protected readonly texto = computed(() =>
    this.variante() === 'NUEVAS'
      ? '¡Tienes recomendaciones nuevas!'
      : 'Revisa las recomendaciones hechas para ti',
  );
}
