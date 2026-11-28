import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContadorPendientesService } from '../../core/mensajes/contador-pendientes.service';
import { UsuarioActual } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { BarraInferior } from './barra-inferior';

const base: UsuarioActual = {
  id: 'u1',
  usuario: 'ana.p',
  correo: 'ana@correo.com',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
  nombres: 'Ana',
  apellidos: 'Pérez',
  imagenPerfil: null,
};

describe('BarraInferior', () => {
  async function pintar(usuario: UsuarioActual | null) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(SesionService).usuario.set(usuario);
    const fixture = TestBed.createComponent(BarraInferior);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return Array.from(el.querySelectorAll('a')).map((a) => ({
      texto: a.textContent?.replace(/\s+/g, ' ').trim(),
      href: a.getAttribute('href'),
    }));
  }

  it('visitante: Buscar, Noticias y Check-in (AP4-V1)', async () => {
    const o = await pintar(null);
    expect(o.map((x) => x.texto)).toEqual([
      'searchBuscar',
      'notificationsNoticias',
      'airplane_ticketCheck-in',
    ]);
    expect(o.map((x) => x.href)).toEqual(['/vuelos', '/noticias', '/check-in']);
  });

  it('cliente: Buscar, Noticias, Viajes, Billetera y Perfil; «Check-in» va arriba (AP4-V1)', async () => {
    const o = await pintar(base);
    expect(o.map((x) => x.href)).toEqual([
      '/vuelos',
      '/noticias',
      '/mis-viajes',
      '/billetera',
      '/perfil',
    ]);
    expect(o[2].texto).toBe('luggageViajes');
  });

  it('administrador: Vuelos, Noticias, Mensajes y Perfil (AP4-V1)', async () => {
    const o = await pintar({ ...base, tipo: 'ADMINISTRADOR' });
    expect(o.map((x) => x.texto)).toEqual([
      'flightVuelos',
      'notificationsNoticias',
      'forumMensajes',
      'personPerfil',
    ]);
  });

  it('root: Administradores, Buscar, Noticias y Mi cuenta', async () => {
    const o = await pintar({ ...base, tipo: 'ROOT', usuario: 'root' });
    expect(o.map((x) => x.href)).toEqual(['/administradores', '/vuelos', '/noticias', '/cuenta']);
  });

  it('administrador pendiente: sin barra', async () => {
    const o = await pintar({ ...base, tipo: 'ADMINISTRADOR', estado: 'PENDIENTE_REGISTRO' });
    expect(o).toEqual([]);
  });

  it('HU29-V1-M: «Mensajes» del administrador lleva el contador de pendientes sobre el icono', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(SesionService).usuario.set({ ...base, tipo: 'ADMINISTRADOR' });
    TestBed.inject(ContadorPendientesService).fijar(3);
    const fixture = TestBed.createComponent(BarraInferior);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const enlace = el.querySelector<HTMLAnchorElement>('a[href="/admin/mensajes"]') as HTMLAnchorElement;
    expect(enlace.querySelector('.inferior__contador')?.textContent?.trim()).toBe('3');
    expect(enlace.getAttribute('aria-label')).toBe('Mensajes, 3 pendientes');
    // Las demás opciones no llevan contador.
    expect(el.querySelectorAll('.inferior__contador').length).toBe(1);
  });

  it('sin pendientes no hay contador ni nombre accesible propio', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(SesionService).usuario.set({ ...base, tipo: 'ADMINISTRADOR' });
    const fixture = TestBed.createComponent(BarraInferior);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.inferior__contador')).toBeNull();
    expect(el.querySelector('a[href="/admin/mensajes"]')?.hasAttribute('aria-label')).toBe(false);
  });
});
