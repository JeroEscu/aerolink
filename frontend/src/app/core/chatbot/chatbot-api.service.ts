import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PeticionChatbot, RespuestaChatbot } from '../modelos/chatbot';

/** Asistente por reglas (HU-26). Público: sirve a visitantes y clientes; el backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class ChatbotApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/chatbot`;

  /** Cada mensaje se responde por sí solo: el contexto de la búsqueda viaja en la petición (CB4). */
  enviar(peticion: PeticionChatbot): Promise<RespuestaChatbot> {
    return firstValueFrom(this.http.post<RespuestaChatbot>(`${this.base}/mensajes`, peticion));
  }
}
