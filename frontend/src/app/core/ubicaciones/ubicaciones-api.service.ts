import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Ubicacion } from '../modelos/ubicacion';

/**
 * Catálogos de lugar de nacimiento (CC1). Son públicos y ya vienen ordenados. Cada lista se pide una
 * sola vez mientras la página siga abierta; si la petición falla, el error no se guarda y la
 * siguiente llamada vuelve a pedirla.
 */
@Injectable({ providedIn: 'root' })
export class UbicacionesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/ubicaciones`;
  private readonly cache = new Map<string, Promise<Ubicacion[]>>();

  paises(): Promise<Ubicacion[]> {
    return this.listar('paises');
  }

  departamentos(): Promise<Ubicacion[]> {
    return this.listar('departamentos');
  }

  municipios(codigoDepartamento: string): Promise<Ubicacion[]> {
    return this.listar(`departamentos/${encodeURIComponent(codigoDepartamento)}/municipios`);
  }

  private listar(ruta: string): Promise<Ubicacion[]> {
    const guardada = this.cache.get(ruta);
    if (guardada) {
      return guardada;
    }
    const peticion = firstValueFrom(this.http.get<Ubicacion[]>(`${this.base}/${ruta}`));
    this.cache.set(ruta, peticion);
    peticion.catch(() => this.cache.delete(ruta));
    return peticion;
  }
}
