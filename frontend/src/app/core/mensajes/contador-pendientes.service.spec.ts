import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { ContadorPendientesService } from './contador-pendientes.service';

describe('ContadorPendientesService', () => {
  let servicio: ContadorPendientesService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/admin/mensajes/pendientes`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(ContadorPendientesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('empieza en 0 y refrescar() toma la cantidad del servidor', async () => {
    expect(servicio.cantidad()).toBe(0);
    const promesa = servicio.refrescar();
    http.expectOne(url).flush({ cantidad: 4 });
    await promesa;
    expect(servicio.cantidad()).toBe(4);
  });

  it('si la consulta falla conserva el último valor', async () => {
    servicio.fijar(2);
    const promesa = servicio.refrescar();
    http.expectOne(url).flush({}, { status: 500, statusText: 'Error' });
    await promesa;
    expect(servicio.cantidad()).toBe(2);
  });

  it('una respuesta vieja no pisa a una más nueva', async () => {
    const primera = servicio.refrescar();
    const peticionVieja = http.expectOne(url);
    const segunda = servicio.refrescar();
    const peticionNueva = http.expectOne(url);
    peticionNueva.flush({ cantidad: 5 });
    await segunda;
    peticionVieja.flush({ cantidad: 1 });
    await primera;
    expect(servicio.cantidad()).toBe(5);
  });

  it('fijar() y reiniciar() cambian el valor sin consultar', () => {
    servicio.fijar(7);
    expect(servicio.cantidad()).toBe(7);
    servicio.reiniciar();
    expect(servicio.cantidad()).toBe(0);
  });
});
