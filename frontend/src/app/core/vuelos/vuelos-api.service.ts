import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CalculoVuelo,
  Ciudad,
  DatosCalculo,
  DatosEditarVuelo,
  DatosProgramarVuelo,
  FichaVuelo,
  FiltrosVuelos,
  PaginaVuelos,
  VentasVuelo,
  VueloCancelado,
  VueloDestacado,
  VueloEditado,
  VueloEdicion,
  VueloProgramado,
} from '../modelos/vuelo';

/** Vuelos del administrador (HU-9, U7) y catálogo de ciudades. Propaga el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class VuelosApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;
  private ciudadesGuardadas: Promise<Ciudad[]> | null = null;

  /** Catálogo público de ciudades; se pide una vez y, si falla, la siguiente llamada reintenta. */
  ciudades(): Promise<Ciudad[]> {
    if (this.ciudadesGuardadas === null) {
      const peticion = firstValueFrom(this.http.get<Ciudad[]>(`${this.base}/ciudades`));
      this.ciudadesGuardadas = peticion;
      peticion.catch(() => (this.ciudadesGuardadas = null));
    }
    return this.ciudadesGuardadas;
  }

  /** Datos calculados de la tarjeta; no escribe nada. */
  calcular(datos: DatosCalculo): Promise<CalculoVuelo> {
    let params = new HttpParams().set('tipo', datos.tipo).set('idOrigen', datos.idOrigen);
    for (const clave of ['idDestino', 'fecha', 'hora'] as const) {
      const valor = datos[clave];
      if (valor) {
        params = params.set(clave, valor);
      }
    }
    return firstValueFrom(
      this.http.get<CalculoVuelo>(`${this.base}/admin/vuelos/calculo`, { params }),
    );
  }

  /** Programa el vuelo (multipart). */
  programar(datos: DatosProgramarVuelo): Promise<VueloProgramado> {
    const cuerpo = new FormData();
    cuerpo.append('tipo', datos.tipo);
    cuerpo.append('idOrigen', datos.idOrigen);
    cuerpo.append('idDestino', datos.idDestino);
    cuerpo.append('fecha', datos.fecha);
    cuerpo.append('hora', datos.hora);
    cuerpo.append('costoEconomica', datos.costoEconomica);
    cuerpo.append('costoPrimera', datos.costoPrimera);
    if (datos.imagen !== null) {
      cuerpo.append('imagen', datos.imagen);
    }
    return firstValueFrom(this.http.post<VueloProgramado>(`${this.base}/admin/vuelos`, cuerpo));
  }

  /** Imagen genérica del sistema, para la vista previa antes de elegir el destino (E4). */
  async imagenGenerica(): Promise<string> {
    const r = await firstValueFrom(
      this.http.get<{ imagenUrl: string }>(`${this.base}/ciudades/imagen-generica`),
    );
    return r.imagenUrl;
  }

  /** Datos para la pantalla de edición; 404 si no existe. */
  obtenerParaEditar(codigo: string): Promise<VueloEdicion> {
    return firstValueFrom(
      this.http.get<VueloEdicion>(`${this.base}/admin/vuelos/${encodeURIComponent(codigo)}`),
    );
  }

  /** Edita el vuelo (multipart); solo viajan los campos definidos. */
  editar(codigo: string, datos: DatosEditarVuelo): Promise<VueloEditado> {
    const cuerpo = new FormData();
    cuerpo.append('version', String(datos.version));
    for (const clave of ['fecha', 'hora', 'costoEconomica', 'costoPrimera'] as const) {
      const valor = datos[clave];
      if (valor !== undefined) {
        cuerpo.append(clave, valor);
      }
    }
    if (datos.quitarImagen === true) {
      cuerpo.append('quitarImagen', 'true');
    }
    if (datos.imagen) {
      cuerpo.append('imagen', datos.imagen);
    }
    return firstValueFrom(
      this.http.patch<VueloEditado>(
        `${this.base}/admin/vuelos/${encodeURIComponent(codigo)}`,
        cuerpo,
      ),
    );
  }

  /** Tiquetes pagados y reservas sin pagar de un vuelo (para el diálogo de fuerza mayor). */
  ventas(codigo: number): Promise<VentasVuelo> {
    return firstValueFrom(this.http.get<VentasVuelo>(`${this.base}/admin/vuelos/${codigo}/ventas`));
  }

  /** Cancela un vuelo sin ventas; `version` es la de la fila (409 si cambió). */
  cancelar(codigo: number, version: number): Promise<VueloCancelado> {
    return firstValueFrom(
      this.http.post<VueloCancelado>(`${this.base}/admin/vuelos/${codigo}/cancelar`, { version }),
    );
  }

  /** Una página de 10, por salida ascendente. */
  listar(filtros: FiltrosVuelos, pagina: number): Promise<PaginaVuelos> {
    let params = new HttpParams().set('pagina', pagina);
    for (const clave of Object.keys(filtros) as (keyof FiltrosVuelos)[]) {
      const valor = filtros[clave];
      if (valor !== null) {
        params = params.set(clave, valor);
      }
    }
    return firstValueFrom(this.http.get<PaginaVuelos>(`${this.base}/admin/vuelos`, { params }));
  }

  /** Hasta 6 vuelos más recientes del inicio (público). */
  destacados(): Promise<VueloDestacado[]> {
    return firstValueFrom(this.http.get<VueloDestacado[]>(`${this.base}/vuelos/destacados`));
  }

  /** Ficha pública de un vuelo; 404 si no existe. */
  ficha(codigo: string): Promise<FichaVuelo> {
    return firstValueFrom(
      this.http.get<FichaVuelo>(`${this.base}/vuelos/${encodeURIComponent(codigo)}`),
    );
  }
}
