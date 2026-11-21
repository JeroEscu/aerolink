import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { SesionService } from '../../core/sesion/sesion.service';
import { esRutaAfin, OpcionMenu, opcionesDeMenu } from '../opciones-menu';

/** Barra inferior de móvil (menos de 600 px): icono y etiqueta de cada opción del rol (`AP-V4`). */
@Component({
  selector: 'app-barra-inferior',
  imports: [MatIcon, RouterLink, RouterLinkActive],
  templateUrl: './barra-inferior.html',
  styleUrl: './barra-inferior.scss',
})
export class BarraInferior {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** En móvil el carrito va en la barra superior, no en esta. */
  protected readonly opciones = computed(() =>
    opcionesDeMenu(this.sesion.rol(), this.sesion.pendiente()).filter((o) => !o.soloBarraSuperior),
  );

  /** Opción resaltada por una ruta afín (el recorrido de reserva mantiene «Buscar»). */
  protected esAfin(opcion: OpcionMenu): boolean {
    return esRutaAfin(opcion, this.url());
  }
}
