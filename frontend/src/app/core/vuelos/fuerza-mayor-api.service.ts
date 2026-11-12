import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  DatosConfirmarFuerzaMayor,
  PantallaFuerzaMayor,
  ResultadoFuerzaMayor,
} from '../modelos/fuerza-mayor';

/** Cancelación por fuerza mayor (HU-12). Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class FuerzaMayorApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  /** Datos de la pantalla de resoluciones; 404 si no existe, 409 si no se puede cancelar así. */
  obtener(codigo: string | number): Promise<PantallaFuerzaMayor> {
    return firstValueFrom(
      this.http.get<PantallaFuerzaMayor>(
        `${this.base}/admin/vuelos/${encodeURIComponent(String(codigo))}/fuerza-mayor`,
      ),
    );
  }

  /** Cancela el vuelo y aplica todas las resoluciones en una sola transacción. */
  confirmar(
    codigo: string | number,
    datos: DatosConfirmarFuerzaMayor,
  ): Promise<ResultadoFuerzaMayor> {
    return firstValueFrom(
      this.http.post<ResultadoFuerzaMayor>(
        `${this.base}/admin/vuelos/${encodeURIComponent(String(codigo))}/fuerza-mayor`,
        datos,
      ),
    );
  }
}
