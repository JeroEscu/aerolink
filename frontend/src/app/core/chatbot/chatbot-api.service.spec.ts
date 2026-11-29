import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { PeticionChatbot, RespuestaChatbot } from '../modelos/chatbot';
import { ChatbotApiService } from './chatbot-api.service';

describe('ChatbotApiService', () => {
  let servicio: ChatbotApiService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/chatbot/mensajes`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(ChatbotApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const respuesta: RespuestaChatbot = {
    tema: 'PLAZOS',
    bloques: [],
    acciones: [],
    busqueda: null,
    vuelos: [],
  };

  it('enviar() hace POST /chatbot/mensajes con el cuerpo exacto', async () => {
    const peticion: PeticionChatbot = {
      texto: 'Madrid',
      busqueda: { paso: 'DESTINO', origen: 'uuid-pereira' },
    };
    const promesa = servicio.enviar(peticion);
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      texto: 'Madrid',
      busqueda: { paso: 'DESTINO', origen: 'uuid-pereira' },
    });
    req.flush(respuesta);
    expect(await promesa).toEqual(respuesta);
  });

  it('un botón viaja solo, sin campos de más', async () => {
    const promesa = servicio.enviar({ boton: 'PAGOS' });
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({ boton: 'PAGOS' });
    req.flush(respuesta);
    await promesa;
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.enviar({ boton: 'PAGOS' });
    http
      .expectOne(url)
      .flush({ codigo: 'DEMASIADAS_SOLICITUDES' }, { status: 429, statusText: 'Too Many' });
    await expect(promesa).rejects.toMatchObject({ status: 429 });
  });
});
