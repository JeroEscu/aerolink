import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Billetera, DatosRegistrarTarjeta, Tarjeta } from '../modelos/billetera';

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
}
