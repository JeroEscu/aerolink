import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { Perfil } from '../../core/modelos/perfil';
import { PerfilApiService } from './perfil-api.service';

const URL_PERFIL = `${environment.apiUrl}/usuarios/yo/perfil`;

const perfil: Perfil = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  dni: '1088452310',
  nombres: 'Camila',
  apellidos: 'Ríos',
  fechaNacimiento: '1998-04-12',
  lugarNacimiento: 'Pereira',
  direccionFacturacion: 'Calle 1 # 2-3',
  genero: 'FEMENINO',
  generoOtro: null,
  correo: 'camila@correo.com',
  usuario: 'camila.r',
  imagenPerfil: null,
  suscritoNoticias: true,
};

describe('PerfilApiService', () => {
  let servicio: PerfilApiService;
  let controlador: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(PerfilApiService);
    controlador = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controlador.verify());

  it('obtener() hace GET al perfil', async () => {
    const promesa = servicio.obtener();
    const peticion = controlador.expectOne(URL_PERFIL);
    expect(peticion.request.method).toBe('GET');
    peticion.flush(perfil);
    expect(await promesa).toEqual(perfil);
  });

  it('guardar() hace PUT con el FormData tal cual', async () => {
    const cuerpo = new FormData();
    cuerpo.append('nombres', 'Camila');
    cuerpo.append('quitarImagen', 'true');
    const promesa = servicio.guardar(cuerpo);
    const peticion = controlador.expectOne(URL_PERFIL);
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toBeInstanceOf(FormData);
    expect(peticion.request.body).toBe(cuerpo);
    peticion.flush(perfil);
    expect(await promesa).toEqual(perfil);
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.obtener();
    controlador
      .expectOne(URL_PERFIL)
      .flush({ codigo: 'PROHIBIDO' }, { status: 403, statusText: 'Forbidden' });
    await expect(promesa).rejects.toMatchObject({ status: 403 });
  });
});
