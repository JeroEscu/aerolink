import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { EspacioBurbujasService } from '../../core/burbujas/espacio-burbujas.service';
import { ContadorMensajesService } from '../../core/mensajes/contador-mensajes.service';
import { PanelMensajesService } from '../../core/mensajes/panel-mensajes.service';
import { TipoUsuario, UsuarioActual } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { ConversacionChatbotService } from '../../core/chatbot/conversacion-chatbot.service';
import { BurbujaChatbot } from './burbuja-chatbot';
import { BurbujaMensajes } from './burbuja-mensajes';
import { Burbujas } from './burbujas';

@Component({
  imports: [Burbujas, BurbujaMensajes],
  template: '<app-burbujas><app-burbuja-mensajes /></app-burbujas>',
})
class Anfitrion {}

@Component({ template: '' })
class Pagina {}

@Component({
  imports: [Burbujas, BurbujaMensajes, BurbujaChatbot],
  template: '<app-burbujas><app-burbuja-mensajes /><app-burbuja-chatbot /></app-burbujas>',
})
class AnfitrionConAsistente {}

const usuario = (tipo: TipoUsuario, estado = 'ACTIVO'): UsuarioActual =>
  ({
    id: 'u1',
    usuario: 'ana.p',
    correo: 'ana@correo.com',
    tipo,
    estado,
    nombres: 'Ana',
    apellidos: 'Pérez',
    imagenPerfil: null,
  }) as UsuarioActual;

describe('Burbujas (HU-28)', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let http: HttpTestingController;
  let sesion: SesionService;
  const el = () => fixture.nativeElement as HTMLElement;
  const boton = () => el().querySelector<HTMLButtonElement>('button.burbuja');

  async function montar(u: UsuarioActual | null, sinVistas = 0): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    sesion.usuario.set(u);
    fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    for (const p of http.match(`${environment.apiUrl}/mensajes/no-vistas`)) {
      p.flush({ cantidad: sinVistas });
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('solo el cliente con sesión activa ve la burbuja', async () => {
    await montar(usuario('CLIENTE'));
    expect(boton()).not.toBeNull();
  });

  it.each([
    ['visitante', null],
    ['administrador', usuario('ADMINISTRADOR')],
    ['root', usuario('ROOT')],
    ['cliente pendiente', usuario('CLIENTE', 'PENDIENTE_REGISTRO')],
  ])('%s no la ve', async (_nombre, u) => {
    await montar(u);
    expect(boton()).toBeNull();
  });

  it('sin respuestas nuevas el nombre es «Abrir mensajes» y no hay contador', async () => {
    await montar(usuario('CLIENTE'));
    expect(boton()?.getAttribute('aria-label')).toBe('Abrir mensajes');
    expect(el().querySelector('.burbuja__contador')).toBeNull();
  });

  it('con 2 respuestas nuevas lo anuncia en el nombre y en la región aria-live', async () => {
    await montar(usuario('CLIENTE'), 2);
    expect(boton()?.getAttribute('aria-label')).toBe('Abrir mensajes, 2 respuestas nuevas');
    expect(el().querySelector('.burbuja__contador')?.textContent?.trim()).toBe('2');
    expect(el().querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(
      '2 respuestas nuevas',
    );
  });

  it('con 1 respuesta nueva usa el singular', async () => {
    await montar(usuario('CLIENTE'), 1);
    expect(boton()?.getAttribute('aria-label')).toBe('Abrir mensajes, 1 respuesta nueva');
  });

  it('al pulsarla abre el panel y recuerda la burbuja para devolver el foco', async () => {
    await montar(usuario('CLIENTE'));
    boton()?.click();
    const panel = TestBed.inject(PanelMensajesService);
    expect(panel.abierto()).toBe(true);
    expect(panel.origen).toBe(boton());
  });

  it('el contador del servicio se refleja al cambiar', async () => {
    await montar(usuario('CLIENTE'));
    TestBed.inject(ContadorMensajesService).fijar(3);
    fixture.detectChanges();
    expect(boton()?.getAttribute('aria-label')).toBe('Abrir mensajes, 3 respuestas nuevas');
  });

  it('el contenedor sube con el alto que publica una barra fija y baja al quitarla', async () => {
    await montar(usuario('CLIENTE'));
    const contenedor = el().querySelector<HTMLElement>('app-burbujas') as HTMLElement;
    const espacio = TestBed.inject(EspacioBurbujasService);
    const clave = Symbol('barra');

    espacio.publicar(clave, 72);
    fixture.detectChanges();
    expect(contenedor.style.getPropertyValue('--alto-accion-fija')).toBe('72px');

    espacio.retirar(clave);
    fixture.detectChanges();
    expect(contenedor.style.getPropertyValue('--alto-accion-fija')).toBe('0px');
  });
});

describe('Burbuja del asistente (HU-26)', () => {
  let fixture: ComponentFixture<AnfitrionConAsistente>;
  let chatbot: ConversacionChatbotService;
  const el = () => fixture.nativeElement as HTMLElement;
  const asistente = () =>
    el().querySelector<HTMLButtonElement>('app-burbuja-chatbot button.burbuja');
  const mensajes = () =>
    el().querySelector<HTMLButtonElement>('app-burbuja-mensajes button.burbuja');

  async function montar(u: UsuarioActual | null, url = '/'): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Pagina }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(SesionService).usuario.set(u);
    chatbot = TestBed.inject(ConversacionChatbotService);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(AnfitrionConAsistente);
    fixture.detectChanges();
    for (const p of http.match(`${environment.apiUrl}/mensajes/no-vistas`)) {
      p.flush({ cantidad: 0 });
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it.each([
    ['visitante', null],
    ['cliente', usuario('CLIENTE')],
  ])('%s la ve', async (_nombre, u) => {
    await montar(u);
    expect(asistente()).not.toBeNull();
  });

  it.each([
    ['administrador', usuario('ADMINISTRADOR')],
    ['administrador pendiente', usuario('ADMINISTRADOR', 'PENDIENTE_REGISTRO')],
    ['root', usuario('ROOT')],
  ])('%s no la ve', async (_nombre, u) => {
    await montar(u);
    expect(asistente()).toBeNull();
  });

  it('en /admin/vuelos no aparece; en las páginas de acceso y en /administradores sí', async () => {
    await montar(null, '/admin/vuelos');
    expect(asistente()).toBeNull();
    await TestBed.inject(Router).navigateByUrl('/iniciar-sesion');
    fixture.detectChanges();
    expect(asistente()).not.toBeNull();
    await TestBed.inject(Router).navigateByUrl('/administradores');
    fixture.detectChanges();
    expect(asistente()).not.toBeNull();
  });

  it('tiene el nombre accesible «Abrir el asistente» y aria-expanded según el panel', async () => {
    await montar(null);
    expect(asistente()?.getAttribute('aria-label')).toBe('Abrir el asistente');
    expect(asistente()?.getAttribute('aria-expanded')).toBe('false');
    asistente()?.click();
    fixture.detectChanges();
    expect(chatbot.abierto()).toBe(true);
    expect(chatbot.origen).toBe(asistente());
    expect(asistente()?.getAttribute('aria-expanded')).toBe('true');
  });

  it('al cliente le queda debajo de la de mensajes', async () => {
    await montar(usuario('CLIENTE'));
    const a = mensajes() as HTMLElement;
    const b = asistente() as HTMLElement;
    expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sube con el alto que publica una barra fija (appAccionFija)', async () => {
    await montar(null);
    const contenedor = el().querySelector<HTMLElement>('app-burbujas') as HTMLElement;
    TestBed.inject(EspacioBurbujasService).publicar(Symbol('barra'), 72);
    fixture.detectChanges();
    expect(contenedor.style.getPropertyValue('--alto-accion-fija')).toBe('72px');
    expect(contenedor.contains(asistente())).toBe(true);
  });
});
