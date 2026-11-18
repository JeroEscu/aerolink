import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Billetera,
  DatosRegistrarTarjeta,
  PaginaMovimientos,
  RespuestaRecarga,
  Tarjeta,
  TipoMovimiento,
} from '../modelos/billetera';

/** Billetera del cliente (HU-20 a HU-22). Solo rol CLIENTE; el backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class BilleteraApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/billetera`;

  consultar(): Promise<Billetera> {
    return firstValueFrom(this.http.get<Billetera>(this.base));
  }

  registrar(datos: DatosRegistrarTarjeta): Promise<Tarjeta> {
    return firstValueFrom(this.http.post<Tarjeta>(`${this.base}/tarjetas`, datos));
  }

  recargar(idTarjeta: string, monto: number): Promise<RespuestaRecarga> {
    return firstValueFrom(
      this.http.post<RespuestaRecarga>(`${this.base}/tarjetas/${idTarjeta}/recargas`, { monto }),
    );
  }

  /** Movimientos de una tarjeta, 10 por página, del más reciente al más antiguo. */
  movimientos(
    idTarjeta: string,
    pagina: number,
    tipo: TipoMovimiento | null = null,
  ): Promise<PaginaMovimientos> {
    let params = new HttpParams().set('pagina', pagina);
    if (tipo !== null) {
      params = params.set('tipo', tipo);
    }
    return firstValueFrom(
      this.http.get<PaginaMovimientos>(`${this.base}/tarjetas/${idTarjeta}/movimientos`, {
        params,
      }),
    );
  }
}
