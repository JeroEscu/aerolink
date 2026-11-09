import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PromocionCreada, PromocionDesactivada, PromocionesVuelo } from '../modelos/promocion';

/** Promociones de un vuelo del administrador (HU-13). Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class PromocionesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  private url(codigo: number | string): string {
    return `${this.base}/admin/vuelos/${encodeURIComponent(String(codigo))}/promociones`;
  }

  /** Promociones del vuelo con su efecto y el precio vigente; 404 si el vuelo no existe. */
  obtener(codigo: number | string): Promise<PromocionesVuelo> {
    return firstValueFrom(this.http.get<PromocionesVuelo>(this.url(codigo)));
  }

  /** Crea una promoción (entero de 1 a 90); no lleva `version`. */
  crear(codigo: number | string, porcentaje: number): Promise<PromocionCreada> {
    return firstValueFrom(this.http.post<PromocionCreada>(this.url(codigo), { porcentaje }));
  }

  /** Desactiva una promoción (no se reactiva); sin cuerpo. */
  desactivar(codigo: number | string, id: string): Promise<PromocionDesactivada> {
    return firstValueFrom(
      this.http.post<PromocionDesactivada>(
        `${this.url(codigo)}/${encodeURIComponent(id)}/desactivar`,
        null,
      ),
    );
  }
}
