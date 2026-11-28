import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AvanceCheckin,
  BloqueCheckin,
  CABECERA_TOKEN_CHECKIN,
  CambioSilla,
  MapaSillas,
  PedidoBuscarReserva,
  ResumenCheckin,
} from './check-in.modelos';

/**
 * Un error de una descarga llega como `Blob`: se lee su JSON para que `mensajeDeError` y
 * `codigoDeError` funcionen igual que con cualquier otra petición.
 */
async function conCuerpoLegible(err: unknown): Promise<unknown> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    try {
      const cuerpo: unknown = JSON.parse(await err.error.text());
      return new HttpErrorResponse({
        error: cuerpo,
        status: err.status,
        statusText: err.statusText,
        url: err.url ?? undefined,
        headers: err.headers,
      });
    } catch {
      return err;
    }
  }
  return err;
}

/**
 * Check-in (HU-23, HU-24). El token del rápido va en `X-Checkin-Token`, nunca en `Authorization`;
 * un token vencido es 409 `CHECKIN_VENCIDO` (no 401: el interceptor no cierra la sesión).
 */
@Injectable({ providedIn: 'root' })
export class CheckInApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/check-in`;

  private cabecera(token: string): { headers: HttpHeaders } {
    return { headers: new HttpHeaders({ [CABECERA_TOKEN_CHECKIN]: token }) };
  }

  /** Check-in rápido: código de reserva y documento de un viajero (404, 409 o 429 si no procede). */
  buscar(pedido: PedidoBuscarReserva): Promise<ResumenCheckin> {
    return firstValueFrom(this.http.post<ResumenCheckin>(`${this.base}/rapido`, pedido));
  }

  /** Check-in identificado: una compra del cliente. */
  abrirCompra(idCompra: string): Promise<ResumenCheckin> {
    return firstValueFrom(
      this.http.get<ResumenCheckin>(`${environment.apiUrl}/compras/${idCompra}/check-in`),
    );
  }

  /** Paso 1: verifica los bloques y asigna las sillas. 400 `DATOS_NO_COINCIDEN` trae `bloques.<i>`. */
  iniciar(token: string, bloques: BloqueCheckin[]): Promise<AvanceCheckin> {
    return firstValueFrom(
      this.http.post<AvanceCheckin>(`${this.base}/iniciar`, { bloques }, this.cabecera(token)),
    );
  }

  /** Paso 2: crea el check-in de los viajeros verificados. */
  confirmar(token: string): Promise<AvanceCheckin> {
    return firstValueFrom(
      this.http.post<AvanceCheckin>(`${this.base}/confirmar`, {}, this.cabecera(token)),
    );
  }

  mapa(token: string, idTiquete: string): Promise<MapaSillas> {
    return firstValueFrom(
      this.http.get<MapaSillas>(`${this.base}/tiquetes/${idTiquete}/mapa`, this.cabecera(token)),
    );
  }

  cambiarSilla(token: string, idTiquete: string, silla: string): Promise<CambioSilla> {
    return firstValueFrom(
      this.http.put<CambioSilla>(
        `${this.base}/tiquetes/${idTiquete}/silla`,
        { silla },
        this.cabecera(token),
      ),
    );
  }

  /** PDF del pasabordo con el token de la reserva (cualquier viajero con el check-in confirmado). */
  async descargarPasabordo(token: string, idTiquete: string): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http.get(`${this.base}/tiquetes/${idTiquete}/pasabordo`, {
          ...this.cabecera(token),
          responseType: 'blob',
        }),
      );
    } catch (err) {
      throw await conCuerpoLegible(err);
    }
  }

  /** PDF del pasabordo para el comprador, desde «Mis viajes». */
  async descargarPasabordoComprador(idCompra: string, idTiquete: string): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http.get(`${environment.apiUrl}/compras/${idCompra}/tiquetes/${idTiquete}/pasabordo`, {
          responseType: 'blob',
        }),
      );
    } catch (err) {
      throw await conCuerpoLegible(err);
    }
  }
}
