import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject, map } from 'rxjs';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { ConversacionChatbotService } from '../../core/chatbot/conversacion-chatbot.service';
import { RespuestaChatbot } from '../../core/modelos/chatbot';
import { PanelChatbot } from './panel-chatbot';

const URL = `${environment.apiUrl}/chatbot/mensajes`;

@Component({ template: '' })
class Pagina {}

const respuesta = (parcial: Partial<RespuestaChatbot> = {}): RespuestaChatbot => ({
  tema: 'PLAZOS',
  bloques: [
    {
      tipo: 'PARRAFO',
      partes: [{ texto: 'La reserva vale ' }, { texto: '24 horas', negrita: true }],
    },
  ],
  acciones: [{ tipo: 'VOLVER_AL_MENU' }],
  busqueda: null,
  vuelos: [],
  ...parcial,
});

const ciudades = [
  { id: 'u-pei', nombre: 'Pereira' },
  { id: 'u-mad', nombre: 'Madrid' },
  { id: 'u-man', nombre: 'Manizales' },
  { id: 'u-san', nombre: 'San Andrés' },
].map((c) => ({
  ...c,
  codigoPais: 'CO',
  zonaHoraria: 'America/Bogota',
  habilitadaInternacional: true,
  imagenUrl: '',
}));

describe('PanelChatbot (HU-26)', () => {
  let fixture: ComponentFixture<PanelChatbot>;
  let http: HttpTestingController;
  let servicio: ConversacionChatbotService;
  let router: Router;
  let movil$: BehaviorSubject<boolean>;
  let origen: HTMLButtonElement;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const botones = () => [...el().querySelectorAll<HTMLButtonElement>('button')];
  const boton = (texto: string) =>
    botones().find((b) => b.textContent?.replace(/\s+/g, ' ').includes(texto)) as HTMLButtonElement;
  const campo = () => q<HTMLTextAreaElement>('#panel-chatbot-campo') as HTMLTextAreaElement;
  const enviarBtn = () => q<HTMLButtonElement>('.enviar') as HTMLButtonElement;

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  }

  async function montar(movil = false, abrir = true): Promise<void> {
    movil$ = new BehaviorSubject(movil);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Pagina }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: BreakpointObserver,
          useValue: {
            observe: () => movil$.pipe(map((matches) => ({ matches, breakpoints: {} }))),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(ConversacionChatbotService);
    router = TestBed.inject(Router);
    origen = document.createElement('button');
    document.body.appendChild(origen);
    fixture = TestBed.createComponent(PanelChatbot);
    fixture.detectChanges();
    if (abrir) {
      servicio.abrir(origen);
      await asentar();
    }
  }

  async function escribir(texto: string): Promise<void> {
    campo().value = texto;
    campo().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  async function enviar(): Promise<void> {
    // jsdom no implementa el envío del formulario con un clic: se lanza el evento `submit`.
    (q('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  async function responder(r: RespuestaChatbot): Promise<void> {
    http.expectOne(URL).flush(r);
    await asentar();
  }

  afterEach(() => {
    origen?.remove();
    // Llegar a un paso de ciudad pide el catálogo; si la prueba no lo atendió, se responde aquí.
    for (const pendiente of http.match(`${environment.apiUrl}/ciudades`)) {
      pendiente.flush(ciudades);
    }
    http.verify();
  });

  it('cerrado no pinta nada ni llama a la API', async () => {
    await montar(false, false);
    expect(q('.panel')).toBeNull();
  });

  it('1: al abrir muestra el saludo, «¿Con qué te ayudo?», los 5 botones y 0/300, sin llamar a la API', async () => {
    await montar();
    const texto = el().textContent ?? '';
    expect(texto).toContain('Soy el asistente de Aerolink');
    expect(texto).toContain('¿Con qué te ayudo?');
    for (const t of [
      'Buscar vuelos',
      'Cómo reservar y comprar',
      'Promociones',
      'Plazos y límites',
      'Pagos',
    ]) {
      expect(boton(t)).toBeTruthy();
    }
    expect(q('.pie__contador')?.textContent?.trim()).toBe('0/300');
    expect(q('h2')?.textContent?.trim()).toBe('Asistente Aerolink');
    http.expectNone(URL);
  });

  it('1: el foco inicial va al título', async () => {
    await montar();
    expect(document.activeElement).toBe(q('h2'));
  });

  it('1: tiene nombre de diálogo, botón de cierre con nombre y, en escritorio, no es modal ni lleva velo', async () => {
    await montar();
    expect(q('.panel')?.getAttribute('role')).toBe('dialog');
    expect(q('.panel')?.getAttribute('aria-labelledby')).toBe('panel-chatbot-titulo');
    expect(q('.panel')?.getAttribute('aria-modal')).toBe('false');
    expect(q('.velo')).toBeNull();
    expect(boton('close').getAttribute('aria-label')).toBe('Cerrar el asistente');
  });

  it('2: un botón agrega el mensaje propio y la respuesta con negritas, sin innerHTML', async () => {
    await montar();
    boton('Plazos y límites').click();
    fixture.detectChanges();
    expect(q('.usuario')?.textContent?.trim()).toBe('Plazos y límites');
    expect(q('.escribiendo')?.textContent).toContain('Escribiendo…');
    expect(q('.escribiendo')?.closest('[aria-live="polite"]')).toBeTruthy();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ boton: 'PLAZOS' });
    req.flush(respuesta());
    await asentar();
    expect(q('.escribiendo')).toBeNull();
    expect(q('.negrita')?.textContent).toBe('24 horas');
  });

  it('2: «Volver al menú» agrega los 5 botones sin llamar a la API', async () => {
    await montar();
    boton('Plazos y límites').click();
    await responder(respuesta());
    const antes = botones().filter((b) => b.textContent?.includes('Pagos')).length;
    boton('Volver al menú').click();
    fixture.detectChanges();
    expect(botones().filter((b) => b.textContent?.includes('Pagos')).length).toBe(antes + 1);
    http.expectNone(URL);
  });

  it('2: un enlace navega con su consulta y en escritorio deja el panel abierto', async () => {
    await montar();
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    boton('Promociones').click();
    await responder(respuesta({ acciones: [{ tipo: 'ENLACE', destino: 'PROMOCIONES' }] }));
    boton('Ver promociones').click();
    expect(navegar).toHaveBeenCalledWith(['/noticias'], { queryParams: { tipo: 'promociones' } });
    expect(servicio.abierto()).toBe(true);
  });

  it('«Ver todos» navega a /vuelos con los criterios como texto y deja el panel abierto', async () => {
    await montar();
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    boton('Promociones').click();
    await responder(
      respuesta({
        acciones: [
          {
            tipo: 'VER_TODOS',
            criterios: { destino: 'abc', precioMaximo: 500000, orden: 'PRECIO_ASC' },
          },
        ],
      }),
    );
    boton('Ver todos en Buscar vuelos').click();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: { destino: 'abc', precioMaximo: '500000', orden: 'PRECIO_ASC' },
    });
    expect(servicio.abierto()).toBe(true);
  });

  it('5: en ORIGEN muestra la ayuda del atajo y sugiere ciudades desde GET /ciudades', async () => {
    await montar();
    boton('Buscar vuelos').click();
    await responder(
      respuesta({ tema: 'BUSCAR_VUELOS', busqueda: { paso: 'ORIGEN' }, acciones: [] }),
    );
    expect(q('.pie__atajo')?.textContent).toContain(
      '«vuelos de Pereira a Madrid el viernes en la tarde»',
    );
    http.expectOne(`${environment.apiUrl}/ciudades`).flush(ciudades);
    await asentar();
    await escribir('ma');
    expect(
      [...el().querySelectorAll('.sugerencia')].map((b) =>
        b.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['flight_land Cualquier ciudad', 'flight_land Madrid', 'flight_land Manizales']);
  });

  it('5: elegir una sugerencia envía su nombre como texto (cuenta como mensaje) con el contexto', async () => {
    await montar();
    servicio.busqueda.set({ paso: 'DESTINO', origen: { id: 'u-pei', nombre: 'Pereira' } });
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/ciudades`).flush(ciudades);
    await asentar();
    await escribir('ma');
    (el().querySelectorAll('.sugerencia')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('.usuario')?.textContent?.trim()).toBe('Madrid');
    const req = http.expectOne(URL);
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
    await asentar();
  });

  it('5: en DESTINO las sugerencias no incluyen la ciudad de origen', async () => {
    await montar();
    servicio.busqueda.set({ paso: 'DESTINO', origen: { id: 'u-mad', nombre: 'Madrid' } });
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/ciudades`).flush(ciudades);
    await asentar();
    await escribir('ma');
    expect(
      [...el().querySelectorAll('.sugerencia')].map((b) => b.textContent?.includes('Manizales')),
    ).toEqual([false, true]);
  });

  it('«Cualquier ciudad» se ve primera con el campo vacío y envía ese texto', async () => {
    await montar();
    servicio.busqueda.set({ paso: 'ORIGEN' });
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/ciudades`).flush(ciudades);
    await asentar();
    const pildoras = el().querySelectorAll<HTMLButtonElement>('.sugerencia');
    expect(pildoras).toHaveLength(1);
    expect(pildoras[0].textContent).toContain('Cualquier ciudad');
    pildoras[0].click();
    fixture.detectChanges();
    expect(q('.usuario')?.textContent?.trim()).toBe('Cualquier ciudad');
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ texto: 'Cualquier ciudad', busqueda: { paso: 'ORIGEN' } });
    req.flush(
      respuesta({
        busqueda: { paso: 'DESTINO', origen: { id: 'CUALQUIERA', nombre: 'Cualquier ciudad' } },
      }),
    );
    await asentar();
    expect(el().querySelectorAll('.sugerencia')[0].textContent).toContain('Cualquier ciudad');
  });

  it('con origen «cualquiera» el contexto reenvía solo el id y FECHA sin acciones no muestra «Omitir fecha»', async () => {
    await montar();
    const cualquiera = { id: 'CUALQUIERA', nombre: 'Cualquier ciudad' };
    servicio.busqueda.set({ paso: 'DESTINO', origen: cualquiera });
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/ciudades`).flush(ciudades);
    await asentar();
    (q('.sugerencia') as HTMLButtonElement).click();
    const req = http.expectOne(URL);
    expect(req.request.body.busqueda).toEqual({ paso: 'DESTINO', origen: 'CUALQUIERA' });
    req.flush(
      respuesta({
        busqueda: { paso: 'FECHA', origen: cualquiera, destino: cualquiera },
        acciones: [],
      }),
    );
    await asentar();
    expect(botones().some((b) => b.textContent?.includes('Omitir fecha'))).toBe(false);
  });

  it('5: en FECHA el campo trae el marcador del ejemplo y «Omitir fecha» envía omitirFecha', async () => {
    await montar();
    servicio.busqueda.set({
      paso: 'FECHA',
      origen: { id: 'u-pei', nombre: 'Pereira' },
      destino: { id: 'u-mad', nombre: 'Madrid' },
    });
    fixture.detectChanges();
    expect(campo().placeholder).toBe('Escribe la fecha, por ejemplo 12/12/2026');
    expect(q('.pie__atajo')).toBeNull();
    servicio.mensajes.update((l) => [
      ...l,
      { id: 99, autor: 'bot', bloques: [], vuelos: [], acciones: [{ tipo: 'OMITIR_FECHA' }] },
    ]);
    fixture.detectChanges();
    boton('Omitir fecha').click();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({
      omitirFecha: true,
      busqueda: { paso: 'FECHA', origen: 'u-pei', destino: 'u-mad' },
    });
    req.flush(respuesta({ busqueda: null }));
    await asentar();
    expect(q('.usuario')?.textContent?.trim()).toBe('Omitir fecha');
  });

  it('5: los resultados traen tarjetas y «Ver vuelo» navega con volverA', async () => {
    await montar();
    const navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    boton('Buscar vuelos').click();
    await responder(
      respuesta({
        tema: 'BUSQUEDA',
        acciones: [{ tipo: 'VOLVER_AL_MENU' }],
        vuelos: [
          {
            codigo: 1044,
            tipo: 'NACIONAL',
            origen: 'Pereira',
            destino: 'Madrid',
            salida: {
              instante: '2026-12-08T03:30:00.000Z',
              fecha: '08/12/2026',
              hora: '22:30',
              ciudad: 'Pereira',
              zona: 'UTC-5',
            },
            precioDesde: 3180000,
          },
        ],
      }),
    );
    expect(q('.vuelo')?.textContent).toContain('Vuelo 1044');
    boton('Ver vuelo').click();
    expect(navegar).toHaveBeenCalledWith('/vuelos/1044', { state: { volverA: router.url } });
  });

  it('6: sin resultados ofrece «Buscar otros vuelos», que reinicia la búsqueda', async () => {
    await montar();
    boton('Buscar vuelos').click();
    await responder(
      respuesta({
        bloques: [
          {
            tipo: 'PARRAFO',
            partes: [{ texto: 'No encontré vuelos de Cali a Pereira por ahora.' }],
          },
        ],
        acciones: [{ tipo: 'BUSCAR_DE_NUEVO' }, { tipo: 'VOLVER_AL_MENU' }],
      }),
    );
    boton('Buscar otros vuelos').click();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ boton: 'BUSCAR_VUELOS' });
    req.flush(respuesta({ busqueda: { paso: 'ORIGEN' }, acciones: [] }));
    await asentar();
    expect(q('.pie__atajo')).toBeTruthy();
  });

  it('4: la excepción del visitante ofrece «Iniciar sesión» y «Registrarse»', async () => {
    await montar();
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await escribir('quiero cambiar mi silla');
    await enviar();
    await responder(
      respuesta({
        tema: 'FUERA_DE_ALCANCE',
        acciones: [
          { tipo: 'ENLACE', destino: 'INICIAR_SESION' },
          { tipo: 'ENLACE', destino: 'REGISTRARSE' },
          { tipo: 'VOLVER_AL_MENU' },
        ],
      }),
    );
    expect(boton('Iniciar sesión')).toBeTruthy();
    boton('Registrarse').click();
    expect(navegar).toHaveBeenCalledWith(['/registro'], { queryParams: undefined });
  });

  it('7: enviar vacía el campo, agrega el mensaje y deshabilita «Enviar» mientras responde', async () => {
    await montar();
    await escribir('  ¿cuánto dura una reserva?  ');
    expect(enviarBtn().disabled).toBe(false);
    await enviar();
    expect(campo().value).toBe('');
    expect(enviarBtn().disabled).toBe(true);
    expect(q('.usuario')?.textContent?.trim()).toBe('¿cuánto dura una reserva?');
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ texto: '¿cuánto dura una reserva?' });
    req.flush(respuesta());
    await asentar();
  });

  it('7: el contador muestra n/300 y el vacío deja «Enviar» deshabilitado', async () => {
    await montar();
    expect(enviarBtn().disabled).toBe(true);
    await escribir('hola');
    expect(q('.pie__contador')?.textContent?.trim()).toBe('4/300');
    await escribir('   ');
    expect(enviarBtn().disabled).toBe(true);
  });

  it('7: con 300 caracteres se puede enviar; con 312 aparece el error y «Enviar» se deshabilita', async () => {
    await montar();
    await escribir('a'.repeat(300));
    expect(enviarBtn().disabled).toBe(false);
    expect(q('.pie__error')).toBeNull();

    await escribir('a'.repeat(312));
    expect(q('.pie__contador')?.textContent?.trim()).toBe('312/300');
    expect(q('.pie__contador')?.classList).toContain('pie__contador--error');
    expect(q('.pie__error')?.textContent).toContain('El mensaje no puede pasar de 300 caracteres.');
    expect(q('.pie__error')?.getAttribute('role')).toBe('alert');
    expect(campo().getAttribute('aria-invalid')).toBe('true');
    expect(enviarBtn().disabled).toBe(true);
    await enviar();
    http.expectNone(URL);
  });

  it('7: los emojis cuentan como un carácter', async () => {
    await montar();
    await escribir('😀'.repeat(300));
    expect(q('.pie__contador')?.textContent?.trim()).toBe('300/300');
    expect(enviarBtn().disabled).toBe(false);
  });

  it('7: un 429 muestra el aviso, quita el mensaje y devuelve el texto al campo', async () => {
    await montar();
    await escribir('hola');
    await enviar();
    http
      .expectOne(URL)
      .flush({ codigo: 'DEMASIADAS_SOLICITUDES' }, { status: 429, statusText: 'Too Many' });
    await asentar();
    expect(q('app-aviso')?.textContent).toContain(
      'Estás enviando mensajes muy rápido. Espera unos segundos y vuelve a intentarlo.',
    );
    expect(q('.usuario')).toBeNull();
    expect(campo().value).toBe('hola');
  });

  it('un error de red muestra el aviso con «Reintentar», que reenvía la misma petición', async () => {
    await montar();
    await escribir('hola');
    await enviar();
    http.expectOne(URL).error(new ProgressEvent('error'));
    await asentar();
    expect(q('app-aviso')?.textContent).toContain(
      'No pudimos responder. Revisa tu conexión e inténtalo de nuevo.',
    );
    expect(q('.usuario')?.textContent?.trim()).toBe('hola');
    boton('Reintentar').click();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ texto: 'hola' });
    req.flush(respuesta());
    await asentar();
    expect(q('app-aviso')).toBeNull();
    expect(el().querySelectorAll('.usuario')).toHaveLength(1);
  });

  it('el lector de pantalla recibe solo el último mensaje del asistente', async () => {
    await montar();
    boton('Plazos y límites').click();
    await responder(respuesta());
    const regiones = [...el().querySelectorAll('p.solo-lectores[aria-live="polite"]')];
    expect(regiones).toHaveLength(1);
    expect(regiones[0].textContent).toBe('La reserva vale 24 horas');
  });

  it('Esc cierra el panel con el foco dentro y el foco vuelve a la burbuja', async () => {
    await montar();
    expect(document.activeElement).toBe(q('h2'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await asentar();
    expect(servicio.abierto()).toBe(false);
    expect(q('.panel')).toBeNull();
    expect(document.activeElement).toBe(origen);
  });

  it('el botón de cierre cierra y devuelve el foco a la burbuja', async () => {
    await montar();
    boton('close').click();
    await asentar();
    expect(servicio.abierto()).toBe(false);
    expect(document.activeElement).toBe(origen);
  });

  it('en escritorio, Esc con el foco fuera del panel no lo cierra', async () => {
    await montar();
    origen.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await asentar();
    expect(servicio.abierto()).toBe(true);
  });

  it('al reabrir conserva la conversación', async () => {
    await montar();
    boton('Plazos y límites').click();
    await responder(respuesta());
    servicio.cerrar();
    await asentar();
    servicio.abrir(origen);
    await asentar();
    expect(q('.usuario')?.textContent?.trim()).toBe('Plazos y límites');
  });

  describe('móvil', () => {
    it('es modal con velo, y el foco queda atrapado en el panel', async () => {
      await montar(true);
      expect(q('.velo')).toBeTruthy();
      expect(q('.panel')?.getAttribute('aria-modal')).toBe('true');
      expect(el().querySelector('.cdk-focus-trap-anchor')).toBeTruthy();
    });

    it('Esc cierra aunque el foco esté fuera', async () => {
      await montar(true);
      origen.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await asentar();
      expect(servicio.abierto()).toBe(false);
    });

    it('un enlace cierra el panel antes de navegar y conserva la conversación', async () => {
      await montar(true);
      const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      boton('Promociones').click();
      await responder(respuesta({ acciones: [{ tipo: 'ENLACE', destino: 'PROMOCIONES' }] }));
      boton('Ver promociones').click();
      expect(servicio.abierto()).toBe(false);
      expect(navegar).toHaveBeenCalled();
      expect(servicio.mensajes().length).toBeGreaterThan(2);
    });

    it('«Ver todos» cierra el panel antes de navegar', async () => {
      await montar(true);
      const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      boton('Promociones').click();
      await responder(
        respuesta({ acciones: [{ tipo: 'VER_TODOS', criterios: { clase: 'PRIMERA' } }] }),
      );
      boton('Ver todos en Buscar vuelos').click();
      expect(servicio.abierto()).toBe(false);
      expect(navegar).toHaveBeenCalledWith(['/vuelos'], { queryParams: { clase: 'PRIMERA' } });
    });

    it('al navegar por otro medio se cierra', async () => {
      await montar(true);
      await router.navigateByUrl('/otra');
      await asentar();
      expect(servicio.abierto()).toBe(false);
    });

    it('en escritorio, navegar no lo cierra', async () => {
      await montar(false);
      await router.navigateByUrl('/otra');
      await asentar();
      expect(servicio.abierto()).toBe(true);
    });
  });
});
