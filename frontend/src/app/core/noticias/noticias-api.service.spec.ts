import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { NoticiasApiService } from './noticias-api.service';

describe('NoticiasApiService', () => {
  it('listar() hace GET /noticias con la página', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const servicio = TestBed.inject(NoticiasApiService);
    const http = TestBed.inject(HttpTestingController);
    const promesa = servicio.listar(2);
    const peticion = http.expectOne((r) => r.url === `${environment.apiUrl}/noticias`);
    expect(peticion.request.params.get('pagina')).toBe('2');
    const cuerpo = { elementos: [], total: 0, pagina: 2, tamano: 10 };
    peticion.flush(cuerpo);
    expect(await promesa).toEqual(cuerpo);
    http.verify();
  });
});
