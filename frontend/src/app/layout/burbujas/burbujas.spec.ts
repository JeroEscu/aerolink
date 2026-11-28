import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { EspacioBurbujasService } from '../../core/burbujas/espacio-burbujas.service';
import { ContadorMensajesService } from '../../core/mensajes/contador-mensajes.service';
import { PanelMensajesService } from '../../core/mensajes/panel-mensajes.service';
import { TipoUsuario, UsuarioActual } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { BurbujaMensajes } from './burbuja-mensajes';
import { Burbujas } from './burbujas';

@Component({
  imports: [Burbujas, BurbujaMensajes],
  template: '<app-burbujas><app-burbuja-mensajes /></app-burbujas>',
})
class Anfitrion {}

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
