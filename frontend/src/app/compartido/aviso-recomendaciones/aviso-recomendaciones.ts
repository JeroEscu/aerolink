import { Component, computed, inject, input } from '@angular/core';
import { MatAnchor } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { RUTA_RECOMENDACIONES } from '../../core/rutas';
import { Aviso } from '../aviso/aviso';

/** `NUEVAS`: hay una recomendación sin ver; `REVISAR`: hay recomendaciones, pero ya vistas. */
export type VarianteAvisoRecomendaciones = 'NUEVAS' | 'REVISAR';

/**
 * Aviso de recomendaciones (`HU27-V1`, `HU27-V2`): aviso en línea de Información con «Ver
 * recomendaciones» (secundario) hacia `/recomendaciones`. Con `NUEVAS` dice «¡Tienes
 * recomendaciones nuevas!»; con `REVISAR`, «Revisa las recomendaciones hechas para ti». Quien lo
 * usa decide cuándo mostrarlo. Al abrir las recomendaciones lleva en el estado de la navegación la
 * URL actual, para que su «Volver» regrese a esta misma pantalla.
 */
@Component({
  selector: 'app-aviso-recomendaciones',
  imports: [RouterLink, MatAnchor, MatIcon, Aviso],
  templateUrl: './aviso-recomendaciones.html',
  styleUrl: './aviso-recomendaciones.scss',
})
export class AvisoRecomendaciones {
  private readonly router = inject(Router);
  /** URL actual; se actualiza al terminar cada navegación, aunque este aviso no se vuelva a pintar. */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly variante = input<VarianteAvisoRecomendaciones>('NUEVAS');

  protected readonly ruta = RUTA_RECOMENDACIONES;
  protected readonly texto = computed(() =>
    this.variante() === 'NUEVAS'
      ? '¡Tienes recomendaciones nuevas!'
      : 'Revisa las recomendaciones hechas para ti',
  );

  /** Estado de la navegación hacia las recomendaciones: la URL actual, para que «Volver» regrese a ella. */
  protected readonly estado = computed(() => ({ volverA: this.url() }));
}
