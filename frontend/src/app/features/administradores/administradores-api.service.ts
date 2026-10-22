import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Administrador,
  EstadoAdministrador,
  PaginaAdministradores,
  RespuestaMensaje,
} from '../../core/modelos/administrador';

/** Administración de administradores (solo root). Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class AdministradoresApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/administradores`;

  /** HU-6: crea un administrador pendiente y envía sus credenciales temporales. */
  crear(correo: string): Promise<Administrador> {
    return firstValueFrom(this.http.post<Administrador>(this.url, { correo }));
  }

  /** HU-6: genera y envía una nueva clave inicial a un administrador pendiente. */
  reenviarClave(id: string): Promise<RespuestaMensaje> {
    return firstValueFrom(
      this.http.post<RespuestaMensaje>(`${this.url}/${encodeURIComponent(id)}/reenviar-clave`, {}),
    );
  }

  /** HU-8: una página de 10, de la más reciente a la más antigua, con filtro opcional de estado. */
  listar(estado: EstadoAdministrador | null, pagina: number): Promise<PaginaAdministradores> {
    let params = new HttpParams().set('pagina', pagina);
    if (estado !== null) {
      params = params.set('estado', estado);
    }
    return firstValueFrom(this.http.get<PaginaAdministradores>(this.url, { params }));
  }

  desactivar(id: string): Promise<Administrador> {
    return firstValueFrom(
      this.http.post<Administrador>(`${this.url}/${encodeURIComponent(id)}/desactivar`, {}),
    );
  }

  reactivar(id: string): Promise<Administrador> {
    return firstValueFrom(
      this.http.post<Administrador>(`${this.url}/${encodeURIComponent(id)}/reactivar`, {}),
    );
  }

  eliminar(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.url}/${encodeURIComponent(id)}`));
  }
}
