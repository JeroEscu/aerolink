import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { RevalidacionSesionService } from './core/sesion/revalidacion-sesion.service';
import { InactividadService } from './core/sesion/inactividad.service';
import { BarraInferior } from './layout/barra-inferior/barra-inferior';
import { BarraSuperior } from './layout/barra-superior/barra-superior';

/** La ruta activa más profunda (la que se ve en pantalla). */
function hojaDe(ruta: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  let actual = ruta;
  while (actual.firstChild) {
    actual = actual.firstChild;
  }
  return actual;
}

@Component({
  imports: [RouterOutlet, BarraSuperior, BarraInferior],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  // Arranca el vigilante de inactividad: solo actúa mientras haya sesión.
  protected readonly inactividad = inject(InactividadService);
  // Arranca la revalidación: al cambiar de ruta y al volver a la pestaña se confirma que la cuenta sigue disponible.
  protected readonly revalidacion = inject(RevalidacionSesionService);

  /** Las pantallas de acceso llevan `data: { sinBarra: true }` y no muestran la barra superior. */
  protected readonly sinBarra = toSignal(
    this.router.events.pipe(
      filter((evento) => evento instanceof NavigationEnd),
      map(() => hojaDe(this.router.routerState.snapshot.root).data['sinBarra'] === true),
    ),
    { initialValue: false },
  );
}
