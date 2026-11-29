import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AvisoRecomendaciones,
  Recomendaciones,
  SeccionRecomendaciones,
} from '../modelos/recomendacion';

/** Recomendaciones de vuelos del cliente (HU-27). Solo rol CLIENTE; el backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class RecomendacionesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/recomendaciones`;

  /** Abre la página: calcula si pasaron 24 h, marca la última como vista y devuelve la lista válida. */
  abrir(): Promise<Recomendaciones> {
    return firstValueFrom(this.http.post<Recomendaciones>(`${this.base}/apertura`, {}));
  }

  /** «Actualizar»: fuerza el cálculo (RV14). */
  actualizar(): Promise<Recomendaciones> {
    return firstValueFrom(this.http.post<Recomendaciones>(`${this.base}/actualizacion`, {}));
  }

  /** Sección de Buscar vuelos: no calcula; marca vista si hay vuelos (P3a). */
  seccion(): Promise<SeccionRecomendaciones> {
    return firstValueFrom(this.http.post<SeccionRecomendaciones>(`${this.base}/seccion`, {}));
  }

  /** Aviso del inicio: no marca nada. */
  aviso(): Promise<AvisoRecomendaciones> {
    return firstValueFrom(this.http.get<AvisoRecomendaciones>(`${this.base}/aviso`));
  }
}
