import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PaginaNoticias } from '../modelos/noticia';

/** Noticias públicas (CU-28): 10 por página, de la más reciente a la más antigua. */
@Injectable({ providedIn: 'root' })
export class NoticiasApiService {
  private readonly http = inject(HttpClient);

  listar(pagina: number): Promise<PaginaNoticias> {
    const params = new HttpParams().set('pagina', pagina);
    return firstValueFrom(
      this.http.get<PaginaNoticias>(`${environment.apiUrl}/noticias`, { params }),
    );
  }
}
