import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CriteriosBusqueda, OrdenBusqueda, PaginaBusqueda } from '../modelos/busqueda';
import { parametrosDeApi } from './criterios-url';

/** Búsqueda pública de vuelos (HU-14). Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class BusquedaApiService {
  private readonly http = inject(HttpClient);

  /** Una página de `GET /api/vuelos`; solo viajan los criterios con valor. */
  buscar(
    criterios: CriteriosBusqueda,
    orden: OrdenBusqueda,
    pagina: number,
  ): Promise<PaginaBusqueda> {
    const params = new HttpParams({ fromObject: parametrosDeApi(criterios, orden, pagina) });
    return firstValueFrom(
      this.http.get<PaginaBusqueda>(`${environment.apiUrl}/vuelos`, { params }),
    );
  }
}
