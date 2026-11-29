import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CantidadMensajes,
  EstadoMensaje,
  MensajeAbierto,
  MensajeMuro,
  PaginaBandeja,
} from '../modelos/mensaje';

/** Bandeja y respuesta de mensajes del administrador (HU-29). El backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class MensajesAdminApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/admin/mensajes`;

  /** Una página de la bandeja (10), del más antiguo al más reciente. */
  bandeja(estado: EstadoMensaje, pagina: number): Promise<PaginaBandeja> {
    const params = new HttpParams().set('estado', estado).set('pagina', pagina);
    return firstValueFrom(this.http.get<PaginaBandeja>(this.base, { params }));
  }

  /** Mensajes PENDIENTES de todos los clientes, para el contador del menú. */
  pendientes(): Promise<CantidadMensajes> {
    return firstValueFrom(this.http.get<CantidadMensajes>(`${this.base}/pendientes`));
  }

  abrir(id: string): Promise<MensajeAbierto> {
    return firstValueFrom(this.http.get<MensajeAbierto>(`${this.base}/${id}`));
  }

  /** Marca un mensaje PENDIENTE como respondido sin escribir respuesta (sin cuerpo; 409 si ya lo atendieron). */
  marcar(id: string): Promise<MensajeMuro> {
    return firstValueFrom(this.http.post<MensajeMuro>(`${this.base}/${id}/marca`, {}));
  }

  /** Responde un mensaje PENDIENTE; el primero que responde gana (409 para los demás). */
  responder(id: string, contenido: string): Promise<MensajeMuro> {
    return firstValueFrom(
      this.http.post<MensajeMuro>(`${this.base}/${id}/respuesta`, { contenido: contenido.trim() }),
    );
  }
}
