import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CantidadMensajes, MensajeMuro, Muro } from '../modelos/mensaje';

/** Mensajes del cliente a los administradores (HU-28). Solo rol CLIENTE; el backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class MensajesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/mensajes`;

  /** Abre el muro: devuelve los mensajes y marca como vistas las respuestas nuevas (`nueva: true`). */
  apertura(): Promise<Muro> {
    return firstValueFrom(this.http.post<Muro>(`${this.base}/apertura`, {}));
  }

  enviar(contenido: string): Promise<MensajeMuro> {
    return firstValueFrom(this.http.post<MensajeMuro>(this.base, { contenido: contenido.trim() }));
  }

  /** Respuestas sin ver, para el contador de la burbuja. */
  noVistas(): Promise<CantidadMensajes> {
    return firstValueFrom(this.http.get<CantidadMensajes>(`${this.base}/no-vistas`));
  }
}
