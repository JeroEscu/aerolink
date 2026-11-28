import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PaginaNoticias, TipoNoticia } from '../modelos/noticia';

/** Noticias públicas (CU-28): 10 por página, de la más reciente a la más antigua. */
@Injectable({ providedIn: 'root' })
export class NoticiasApiService {
  private readonly http = inject(HttpClient);

  /** Sin `tipo` (null o ausente) trae todas las noticias. */
  listar(pagina: number, tipo?: TipoNoticia | null): Promise<PaginaNoticias> {
    let params = new HttpParams().set('pagina', pagina);
    if (tipo) {
      params = params.set('tipo', tipo);
    }
    return firstValueFrom(
      this.http.get<PaginaNoticias>(`${environment.apiUrl}/noticias`, { params }),
    );
  }
}
