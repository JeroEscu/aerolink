import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DatosConfirmarFuerzaMayor, ResultadoFuerzaMayor } from '../modelos/fuerza-mayor';

/** Cancelación por fuerza mayor del administrador (HU-12). Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class FuerzaMayorApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  /** Cancela el vuelo con el motivo elegido; cada comprador elegirá luego la solución de su reserva. */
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
