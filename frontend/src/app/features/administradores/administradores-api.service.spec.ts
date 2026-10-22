import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { Administrador } from '../../core/modelos/administrador';
import { AdministradoresApiService } from './administradores-api.service';

const URL = `${environment.apiUrl}/administradores`;

const administrador: Administrador = {
  id: 'a1',
  correo: 'nuevo@aerolink.com',
  usuario: null,
  nombreCompleto: null,
  estado: 'PENDIENTE_REGISTRO',
  fechaCreacion: '2026-10-16T10:00:00.000Z',
};

describe('AdministradoresApiService', () => {
  let servicio: AdministradoresApiService;
  let controlador: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(AdministradoresApiService);
    controlador = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controlador.verify());

  it('crear() hace POST /administradores con el correo', async () => {
    const promesa = servicio.crear('nuevo@aerolink.com');
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ correo: 'nuevo@aerolink.com' });
    peticion.flush(administrador);
    expect(await promesa).toEqual(administrador);
  });

  it('reenviarClave() hace POST /administradores/:id/reenviar-clave', async () => {
    const promesa = servicio.reenviarClave('a1');
    const peticion = controlador.expectOne(`${URL}/a1/reenviar-clave`);
    expect(peticion.request.method).toBe('POST');
    peticion.flush({ mensaje: 'Enviamos una nueva clave inicial a nuevo@aerolink.com.' });
    expect(await promesa).toEqual({
      mensaje: 'Enviamos una nueva clave inicial a nuevo@aerolink.com.',
    });
  });

  it('listar() hace GET con la página y sin estado cuando no hay filtro', async () => {
    const promesa = servicio.listar(null, 2);
    const peticion = controlador.expectOne((r) => r.url === URL);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.get('pagina')).toBe('2');
    expect(peticion.request.params.has('estado')).toBe(false);
    const pagina = { elementos: [administrador], total: 11, pagina: 2, tamano: 10 };
    peticion.flush(pagina);
    expect(await promesa).toEqual(pagina);
  });

  it('listar() envía el estado del filtro', async () => {
    const promesa = servicio.listar('BLOQUEADO', 1);
    const peticion = controlador.expectOne((r) => r.url === URL);
    expect(peticion.request.params.get('estado')).toBe('BLOQUEADO');
    peticion.flush({ elementos: [], total: 0, pagina: 1, tamano: 10 });
    await promesa;
  });

  it.each(['desactivar', 'reactivar'] as const)(
    '%s() hace POST /administradores/:id/%s',
    async (metodo) => {
      const promesa = servicio[metodo]('a1');
      const peticion = controlador.expectOne(`${URL}/a1/${metodo}`);
      expect(peticion.request.method).toBe('POST');
      peticion.flush(administrador);
      expect(await promesa).toEqual(administrador);
    },
  );

  it('eliminar() hace DELETE /administradores/:id', async () => {
    const promesa = servicio.eliminar('a1');
    const peticion = controlador.expectOne(`${URL}/a1`);
    expect(peticion.request.method).toBe('DELETE');
    peticion.flush(null, { status: 204, statusText: 'No Content' });
    await promesa;
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.crear('x@aerolink.com');
    controlador
      .expectOne(URL)
      .flush({ codigo: 'DATO_REPETIDO' }, { status: 409, statusText: 'Conflict' });
    await expect(promesa).rejects.toMatchObject({ status: 409 });
  });
});
