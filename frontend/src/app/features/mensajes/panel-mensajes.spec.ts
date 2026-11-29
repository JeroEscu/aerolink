import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ContadorMensajesService } from '../../core/mensajes/contador-mensajes.service';
import { PanelMensajesService } from '../../core/mensajes/panel-mensajes.service';
import { MensajeMuro, Muro } from '../../core/modelos/mensaje';
import { SesionService } from '../../core/sesion/sesion.service';
import { PanelMensajes } from './panel-mensajes';

const BASE = `${environment.apiUrl}/mensajes`;

const respondido = (nueva: boolean): MensajeMuro => ({
  id: 'm1',
  contenido: 'Hola, ¿puedo cambiar el nombre?',
  fechaHora: '2026-11-20T14:12:00.000Z',
  estado: 'RESPONDIDO',
  respuesta: {
    id: 'r1',
    contenido: 'No se puede.',
    fechaHora: '2026-11-20T15:05:00.000Z',
    respondidoPor: 'Carlos Medina Ruiz',
    nueva,
  },
});

const pendiente = (id: string): MensajeMuro => ({
  id,
  contenido: `Pendiente ${id}`,
  fechaHora: '2026-11-27T16:20:00.000Z',
  estado: 'PENDIENTE',
  respuesta: null,
});

describe('PanelMensajes (HU-28)', () => {
  let fixture: ComponentFixture<PanelMensajes>;
  let http: HttpTestingController;
  let panel: PanelMensajesService;
  let contador: ContadorMensajesService;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const botonEnviar = () => q<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement;

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  }

  async function abrir(muro: Muro, origen: HTMLElement | null = null, sinVer = 0): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    panel = TestBed.inject(PanelMensajesService);
    contador = TestBed.inject(ContadorMensajesService);
    contador.fijar(sinVer);
    TestBed.inject(SesionService).usuario.set({
      id: 'u1',
      usuario: 'ana.p',
      correo: 'ana@correo.com',
      tipo: 'CLIENTE',
      estado: 'ACTIVO',
      nombres: 'Ana',
      apellidos: 'Pérez',
      imagenPerfil: null,
    });
    fixture = TestBed.createComponent(PanelMensajes);
    fixture.detectChanges();
    panel.abrir(origen);
    fixture.detectChanges();
    http.expectOne(`${BASE}/apertura`).flush(muro);
    await asentar();
  }

  async function escribir(texto: string): Promise<void> {
    const campo = q<HTMLTextAreaElement>('textarea') as HTMLTextAreaElement;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  async function enviar(): Promise<void> {
    // jsdom no implementa el envío del formulario con un clic: se lanza el evento `submit`.
    (q('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('cerrado no pinta nada y no pide el muro', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PanelMensajes);
    fixture.detectChanges();
    expect(q('.panel')).toBeNull();
  });

  it('5.5: al abrir lee el muro, marca «Nueva» y deja el contador en 0', async () => {
    await abrir({ mensajes: [respondido(true), pendiente('m2')], pendientes: 1 });
    expect(contador.cantidad()).toBe(0);
    expect(q('.insignia--nueva')).not.toBeNull();
    expect(el().textContent).toContain('Respondido por');
    expect(el().textContent).toContain('Pendiente');
  });

  it('el contador se fija en 0 aunque hubiera respuestas sin ver', async () => {
    await abrir({ mensajes: [respondido(true)], pendientes: 0 }, null, 2);
    expect(contador.cantidad()).toBe(0);
  });

  it('5.4: sin mensajes muestra el vacío «Aún no has escrito mensajes»', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    expect(q('.vacio__titulo')?.textContent).toContain('Aún no has escrito mensajes');
    expect(q('.vacio__texto')?.textContent).toContain('un administrador te responderá aquí');
  });

  it('el foco inicial queda en el título «Mensajes» y es modal con velo', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    // El foco inicial lo pone CdkTrapFocus sobre `cdkFocusInitial` (jsdom no mide diseño, no lo enfoca).
    const titulo = q('#panel-mensajes-titulo') as HTMLElement;
    expect(titulo.hasAttribute('cdkfocusinitial')).toBe(true);
    expect(titulo.getAttribute('tabindex')).toBe('-1');
    expect(q('.velo')).not.toBeNull();
    expect(q('.panel')?.getAttribute('aria-modal')).toBe('true');
    expect(q('.panel')?.getAttribute('role')).toBe('dialog');
  });

  it('5.1: enviar agrega el mensaje al final como «Pendiente», avisa y vacía el campo', async () => {
    await abrir({ mensajes: [respondido(false)], pendientes: 0 });
    await escribir('  ¿Y el pasabordo?  ');
    await enviar();
    const peticion = http.expectOne(BASE);
    expect(peticion.request.body).toEqual({ contenido: '¿Y el pasabordo?' });
    peticion.flush(pendiente('m9'));
    await asentar();

    const burbujas = el().querySelectorAll('.burbuja--mensaje');
    expect(burbujas.length).toBe(2);
    expect(burbujas[1].textContent).toContain('Pendiente m9');
    expect(q('app-aviso')?.textContent).toContain('Mensaje enviado');
    expect(q<HTMLTextAreaElement>('textarea')?.value).toBe('');
  });

  it('5.2: vacío o solo espacios muestra el error junto al campo y no llama a la API', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    await escribir('   ');
    await enviar();
    expect(q('.pie__error')?.textContent).toContain('Escribe un mensaje antes de enviar.');
    http.expectNone(BASE);
  });

  it('5.2: de más de 1000 caracteres muestra el error, «1.001/1.000» y deshabilita «Enviar»', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    await escribir('a'.repeat(1001));
    expect(q('.pie__error')?.textContent).toContain(
      'El mensaje no puede pasar de 1000 caracteres.',
    );
    expect(q('.pie__contador')?.textContent?.replace(/\s/g, '')).toBe('1.001/1000');
    expect(botonEnviar().disabled).toBe(true);
  });

  it('1000 caracteres con emojis son válidos (cuenta puntos de código)', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    await escribir('😀'.repeat(1000));
    expect(q('.pie__error')).toBeNull();
    expect(botonEnviar().disabled).toBe(false);
  });

  it('5.3: con 3 pendientes muestra el aviso y «Enviar» deshabilitado', async () => {
    await abrir({ mensajes: [pendiente('a'), pendiente('b'), pendiente('c')], pendientes: 3 });
    expect(q('app-aviso')?.textContent).toContain('Espera la respuesta de un administrador');
    expect(botonEnviar().disabled).toBe(true);
  });

  it('un 409 de la API produce el mismo estado que con 3 pendientes', async () => {
    await abrir({ mensajes: [pendiente('a'), pendiente('b')], pendientes: 2 });
    await escribir('otro');
    await enviar();
    http
      .expectOne(BASE)
      .flush(
        {
          codigo: 'LIMITE_MENSAJES_PENDIENTES',
          mensaje: 'Espera la respuesta de un administrador',
        },
        { status: 409, statusText: 'Conflict' },
      );
    await asentar();
    // m4: el muro se relee porque pudo quedar atrasado.
    http
      .expectOne(`${BASE}/apertura`)
      .flush({ mensajes: [pendiente('a'), pendiente('b'), pendiente('c')], pendientes: 3 });
    await asentar();
    expect(q('app-aviso')?.textContent).toContain('Espera la respuesta de un administrador');
    expect(botonEnviar().disabled).toBe(true);
    expect(q<HTMLTextAreaElement>('textarea')?.value).toBe('otro');
    expect(el().querySelectorAll('app-muro-mensajes li').length).toBe(3);
  });

  /** La estrategia real solo bloquea si la página tiene scroll; se cambia por un doble para contar. */
  function espiarBloqueo() {
    const bloqueo = { enable: vi.fn(), disable: vi.fn() };
    TestBed.configureTestingModule({
      providers: [{ provide: ScrollStrategyOptions, useValue: { block: () => bloqueo } }],
    });
    return bloqueo;
  }

  it('m3: el scroll del fondo se bloquea al abrir y se libera al cerrar', async () => {
    const bloqueo = espiarBloqueo();
    await abrir({ mensajes: [], pendientes: 0 });
    expect(bloqueo.enable).toHaveBeenCalled();
    const antes = bloqueo.disable.mock.calls.length;
    (q('.encabezado__cerrar') as HTMLElement).click();
    fixture.detectChanges();
    expect(bloqueo.disable.mock.calls.length).toBeGreaterThan(antes);
  });

  it('m3: al destruir el panel abierto se libera el scroll', async () => {
    const bloqueo = espiarBloqueo();
    await abrir({ mensajes: [], pendientes: 0 });
    const antes = bloqueo.disable.mock.calls.length;
    fixture.destroy();
    expect(bloqueo.disable.mock.calls.length).toBeGreaterThan(antes);
  });

  it('m2: abierto por `/mensajes`, al cerrar el foco va al título de la página', async () => {
    const main = document.createElement('main');
    main.innerHTML = '<h1>Inicio</h1>';
    document.body.appendChild(main);
    await abrir({ mensajes: [], pendientes: 0 });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    await asentar();
    expect(document.activeElement).toBe(main.querySelector('h1'));
    main.remove();
  });

  it('un error de red al enviar muestra el aviso con «Reintentar», que vuelve a enviar', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    await escribir('Hola');
    await enviar();
    http.expectOne(BASE).error(new ProgressEvent('error'), { status: 0 });
    await asentar();
    expect(q('app-aviso')?.textContent).toContain('No hay conexión con el servidor.');
    const reintentar = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reintentar'),
    ) as HTMLButtonElement;
    reintentar.click();
    http.expectOne(BASE).flush(pendiente('m1'));
    await asentar();
    expect(el().querySelectorAll('.burbuja--mensaje').length).toBe(1);
  });

  it('5.6: «Actualizar» vuelve a leer el muro y conserva la marca «Nueva» ya mostrada', async () => {
    await abrir({ mensajes: [respondido(true)], pendientes: 0 });
    const actualizar = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Actualizar'),
    ) as HTMLButtonElement;
    actualizar.click();
    // La segunda lectura ya no trae `nueva` (quedó vista), pero el panel sigue marcándola.
    http.expectOne(`${BASE}/apertura`).flush({
      mensajes: [respondido(false), { ...pendiente('m3'), id: 'm3' }],
      pendientes: 1,
    });
    await asentar();
    expect(el().querySelectorAll('.burbuja--mensaje').length).toBe(2);
    expect(q('.insignia--nueva')).not.toBeNull();
  });

  it('Esc cierra el panel y el foco vuelve a la burbuja', async () => {
    const burbuja = document.createElement('button');
    document.body.appendChild(burbuja);
    await abrir({ mensajes: [], pendientes: 0 }, burbuja);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    await asentar();
    expect(panel.abierto()).toBe(false);
    expect(q('.panel')).toBeNull();
    expect(document.activeElement).toBe(burbuja);
    burbuja.remove();
  });

  it('el clic en el velo y en la X cierran el panel', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    (q('.velo') as HTMLElement).click();
    fixture.detectChanges();
    expect(panel.abierto()).toBe(false);

    panel.abrir();
    fixture.detectChanges();
    http.expectOne(`${BASE}/apertura`).flush({ mensajes: [], pendientes: 0 });
    await asentar();
    (q('.encabezado__cerrar') as HTMLElement).click();
    fixture.detectChanges();
    expect(panel.abierto()).toBe(false);
  });

  it('el foco queda atrapado: CdkTrapFocus rodea el panel con sus dos anclas', async () => {
    await abrir({ mensajes: [], pendientes: 0 });
    const anclas = document.querySelectorAll('.cdk-focus-trap-anchor');
    expect(anclas.length).toBe(2);
    // m3: los anclajes quedan dentro del panel fijo, no como hermanos al final de la página.
    anclas.forEach((a) => expect(q('.panel')?.contains(a)).toBe(true));
  });

  it('muestra el texto de un mensaje como texto plano (sin HTML)', async () => {
    await abrir({
      mensajes: [{ ...pendiente('x'), contenido: '<img src=x onerror=alert(1)>' }],
      pendientes: 1,
    });
    expect(q('.burbuja--mensaje img')).toBeNull();
    expect(q('.burbuja--mensaje')?.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('si no se puede leer el muro muestra el error con «Reintentar»', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    panel = TestBed.inject(PanelMensajesService);
    TestBed.inject(SesionService).usuario.set({
      id: 'u1',
      usuario: 'ana.p',
      correo: 'a@a.com',
      tipo: 'CLIENTE',
      estado: 'ACTIVO',
      nombres: 'Ana',
      apellidos: 'P',
      imagenPerfil: null,
    });
    fixture = TestBed.createComponent(PanelMensajes);
    fixture.detectChanges();
    panel.abrir();
    fixture.detectChanges();
    http.expectOne(`${BASE}/apertura`).error(new ProgressEvent('error'), { status: 0 });
    await asentar();
    expect(q('app-aviso')?.textContent).toContain('No hay conexión con el servidor.');
    expect(q('.vacio')).toBeNull();
  });
});
