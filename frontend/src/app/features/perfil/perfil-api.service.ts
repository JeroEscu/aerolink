import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Perfil } from '../../core/modelos/perfil';

/** Perfil de la persona con sesión (HU-4, HU-5). Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class PerfilApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/usuarios/yo/perfil`;

  obtener(): Promise<Perfil> {
    return firstValueFrom(this.http.get<Perfil>(this.url));
  }

  /** `PUT` multipart: siempre todos los campos editables; la foto solo si cambia. */
  guardar(cuerpo: FormData): Promise<Perfil> {
    return firstValueFrom(this.http.put<Perfil>(this.url, cuerpo));
  }
}
