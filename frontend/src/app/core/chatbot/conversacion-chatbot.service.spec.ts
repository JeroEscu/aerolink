import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PanelMensajesService } from '../mensajes/panel-mensajes.service';
import { RespuestaChatbot } from '../modelos/chatbot';
import { UsuarioActual } from '../modelos/usuario';
import { SesionService } from '../sesion/sesion.service';
import { CHATBOT_ERROR_LIMITE, CHATBOT_ERROR_RED } from './constantes-chatbot';
import { ConversacionChatbotService } from './conversacion-chatbot.service';

const URL = `${environment.apiUrl}/chatbot/mensajes`;

const respuesta = (parcial: Partial<RespuestaChatbot> = {}): RespuestaChatbot => ({
  tema: 'PLAZOS',
  bloques: [{ tipo: 'PARRAFO', partes: [{ texto: 'Respuesta' }] }],
  acciones: [{ tipo: 'VOLVER_AL_MENU' }],
  busqueda: null,
  vuelos: [],
  ...parcial,
});

const usuario = (id: string): UsuarioActual =>
  ({
    id,
    usuario: 'ana.p',
    correo: 'ana@correo.com',
    tipo: 'CLIENTE',
    estado: 'ACTIVO',
    nombres: 'Ana',
    apellidos: 'Pérez',
    imagenPerfil: null,
  }) as UsuarioActual;

describe('ConversacionChatbotService', () => {
  let servicio: ConversacionChatbotService;
  let http: HttpTestingController;
  let sesion: SesionService;
  let panelMensajes: PanelMensajesService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(ConversacionChatbotService);
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    panelMensajes = TestBed.inject(PanelMensajesService);
    TestBed.tick();
  });

  afterEach(() => http.verify());

  /** Deja que la promesa del envío se resuelva tras `flush`. */
  const asentar = () => new Promise((r) => setTimeout(r, 0));

  it('al abrir por primera vez agrega el saludo y el menú, sin llamar a la API', () => {
    servicio.abrir();
    expect(servicio.abierto()).toBe(true);
    const mensajes = servicio.mensajes();
    expect(mensajes).toHaveLength(2);
    expect(mensajes[0]).toMatchObject({ autor: 'bot' });
    expect(JSON.stringify(mensajes[0])).toContain('Soy el asistente de Aerolink');
    expect(mensajes[1]).toMatchObject({ autor: 'bot', acciones: [{ tipo: 'MENU' }] });
    http.expectNone(URL);
  });

  it('al reabrir conserva la conversación, sin repetir el saludo', () => {
    servicio.abrir();
    servicio.cerrar();
    servicio.abrir();
    expect(servicio.mensajes()).toHaveLength(2);
  });

  it('«Volver al menú» agrega el menú sin llamar a la API y abandona la búsqueda', () => {
    servicio.abrir();
    servicio.busqueda.set({ paso: 'ORIGEN' });
    servicio.volverAlMenu();
    expect(servicio.mensajes()).toHaveLength(3);
    expect(servicio.mensajes()[2]).toMatchObject({ acciones: [{ tipo: 'MENU' }] });
    expect(servicio.busqueda()).toBeNull();
    http.expectNone(URL);
  });

  it('un botón agrega el mensaje del usuario y la respuesta, y guarda el paso', async () => {
    servicio.abrir();
    const promesa = servicio.enviarBoton('BUSCAR_VUELOS', 'Buscar vuelos');
    expect(servicio.enviando()).toBe(true);
    expect(servicio.mensajes().at(-1)).toMatchObject({ autor: 'usuario', texto: 'Buscar vuelos' });
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ boton: 'BUSCAR_VUELOS' });
    req.flush(respuesta({ tema: 'BUSCAR_VUELOS', busqueda: { paso: 'ORIGEN' } }));
    expect(await promesa).toBeNull();
    expect(servicio.enviando()).toBe(false);
    expect(servicio.busqueda()).toEqual({ paso: 'ORIGEN' });
    expect(servicio.mensajes().at(-1)).toMatchObject({ autor: 'bot' });
  });

  it('envía el contexto con las ciudades como UUID y aplica el `busqueda` de la respuesta', async () => {
    servicio.abrir();
    servicio.busqueda.set({ paso: 'DESTINO', origen: { id: 'u-pei', nombre: 'Pereira' } });

    let promesa = servicio.enviarTexto('  Madrid ');
    let req = http.expectOne(URL);
    expect(req.request.body).toEqual({
      texto: 'Madrid',
      busqueda: { paso: 'DESTINO', origen: 'u-pei' },
    });
    req.flush(
      respuesta({
        busqueda: {
          paso: 'FECHA',
          origen: { id: 'u-pei', nombre: 'Pereira' },
          destino: { id: 'u-mad', nombre: 'Madrid' },
        },
      }),
    );
    await promesa;
    expect(servicio.busqueda()?.paso).toBe('FECHA');

    promesa = servicio.omitirFecha();
    req = http.expectOne(URL);
    expect(req.request.body).toEqual({
      omitirFecha: true,
      busqueda: { paso: 'FECHA', origen: 'u-pei', destino: 'u-mad' },
    });
    req.flush(respuesta({ busqueda: null }));
    await promesa;
    expect(servicio.busqueda()).toBeNull();
    expect(
      servicio
        .mensajes()
        .filter((m) => m.autor === 'usuario')
        .at(-1),
    ).toMatchObject({
      texto: 'Omitir fecha',
    });
  });

  it('un texto vacío o de más de 300 caracteres no se envía', async () => {
    servicio.abrir();
    expect(await servicio.enviarTexto('   ')).toBeNull();
    expect(await servicio.enviarTexto('a'.repeat(301))).toBeNull();
    http.expectNone(URL);
    expect(servicio.mensajes()).toHaveLength(2);
  });

  it('mientras envía no acepta otro envío', async () => {
    servicio.abrir();
    const primera = servicio.enviarTexto('hola');
    await servicio.enviarTexto('otra');
    http.expectOne(URL).flush(respuesta());
    await primera;
    expect(servicio.mensajes().filter((m) => m.autor === 'usuario')).toHaveLength(1);
  });

  it('un 429 quita el mensaje del usuario y devuelve su texto', async () => {
    servicio.abrir();
    const promesa = servicio.enviarTexto('hola');
    http
      .expectOne(URL)
      .flush({ codigo: 'DEMASIADAS_SOLICITUDES' }, { status: 429, statusText: 'Too Many' });
    expect(await promesa).toBe('hola');
    expect(servicio.mensajes().filter((m) => m.autor === 'usuario')).toHaveLength(0);
    expect(servicio.error()).toEqual({ tipo: 'limite', mensaje: CHATBOT_ERROR_LIMITE });
    expect(servicio.enviando()).toBe(false);
  });

  it('un 429 por un botón quita el mensaje y no devuelve texto', async () => {
    servicio.abrir();
    const promesa = servicio.enviarBoton('PAGOS', 'Pagos');
    http.expectOne(URL).flush({}, { status: 429, statusText: 'Too Many' });
    expect(await promesa).toBeNull();
    expect(servicio.mensajes().filter((m) => m.autor === 'usuario')).toHaveLength(0);
  });

  it('un error de red deja el mensaje y «Reintentar» reenvía la misma petición', async () => {
    servicio.abrir();
    servicio.busqueda.set({ paso: 'ORIGEN' });
    const promesa = servicio.enviarTexto('Pereira');
    http.expectOne(URL).error(new ProgressEvent('error'));
    await promesa;
    expect(servicio.error()).toEqual({ tipo: 'red', mensaje: CHATBOT_ERROR_RED });
    expect(servicio.mensajes().filter((m) => m.autor === 'usuario')).toHaveLength(1);

    const reintento = servicio.reintentar();
    expect(servicio.error()).toBeNull();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ texto: 'Pereira', busqueda: { paso: 'ORIGEN' } });
    req.flush(respuesta());
    await reintento;
    expect(servicio.mensajes().filter((m) => m.autor === 'usuario')).toHaveLength(1);
    expect(servicio.mensajes().at(-1)).toMatchObject({ autor: 'bot' });
  });

  it('«Buscar otros vuelos» pide el botón BUSCAR_VUELOS', async () => {
    servicio.abrir();
    const promesa = servicio.buscarDeNuevo();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ boton: 'BUSCAR_VUELOS' });
    req.flush(respuesta({ busqueda: { paso: 'ORIGEN' } }));
    await promesa;
    expect(
      servicio
        .mensajes()
        .filter((m) => m.autor === 'usuario')
        .at(-1),
    ).toMatchObject({
      texto: 'Buscar otros vuelos',
    });
  });

  describe('sesión (8.8)', () => {
    it('al iniciar sesión se reinicia y se cierra el panel; al abrir sale el saludo', () => {
      servicio.abrir();
      servicio.busqueda.set({ paso: 'ORIGEN' });
      servicio.volverAlMenu();
      expect(servicio.mensajes()).toHaveLength(3);

      sesion.usuario.set(usuario('u1'));
      TestBed.tick();
      expect(servicio.abierto()).toBe(false);
      expect(servicio.mensajes()).toHaveLength(0);
      expect(servicio.busqueda()).toBeNull();

      servicio.abrir();
      expect(servicio.mensajes()).toHaveLength(2);
    });

    it('al cambiar de cuenta o cerrar sesión también se reinicia', () => {
      sesion.usuario.set(usuario('u1'));
      TestBed.tick();
      servicio.abrir();
      sesion.usuario.set(usuario('u2'));
      TestBed.tick();
      expect(servicio.mensajes()).toHaveLength(0);

      servicio.abrir();
      sesion.usuario.set(null);
      TestBed.tick();
      expect(servicio.mensajes()).toHaveLength(0);
      expect(servicio.abierto()).toBe(false);
    });

    it('refrescar al mismo usuario no reinicia', () => {
      sesion.usuario.set(usuario('u1'));
      TestBed.tick();
      servicio.abrir();
      sesion.usuario.set({ ...usuario('u1'), nombres: 'Ana María' });
      TestBed.tick();
      expect(servicio.mensajes()).toHaveLength(2);
      expect(servicio.abierto()).toBe(true);
    });

    it('una respuesta que llega tras el reinicio se descarta', async () => {
      servicio.abrir();
      const promesa = servicio.enviarTexto('hola');
      sesion.usuario.set(usuario('u1'));
      TestBed.tick();
      http.expectOne(URL).flush(respuesta());
      await promesa;
      await asentar();
      expect(servicio.mensajes()).toHaveLength(0);
      expect(servicio.enviando()).toBe(false);
    });
  });

  describe('exclusión mutua con el panel de mensajes', () => {
    it('abrir el chatbot cierra el de mensajes', () => {
      panelMensajes.abrir();
      servicio.abrir();
      expect(panelMensajes.abierto()).toBe(false);
      expect(servicio.abierto()).toBe(true);
    });

    it('abrir mensajes cierra el chatbot sin perder la conversación', () => {
      servicio.abrir();
      servicio.volverAlMenu();
      panelMensajes.abrir();
      TestBed.tick();
      expect(servicio.abierto()).toBe(false);
      expect(servicio.mensajes()).toHaveLength(3);

      servicio.abrir();
      expect(servicio.mensajes()).toHaveLength(3);
      expect(panelMensajes.abierto()).toBe(false);
    });
  });
});
