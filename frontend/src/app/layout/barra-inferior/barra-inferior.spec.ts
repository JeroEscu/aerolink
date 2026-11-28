import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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

  it('administrador: Vuelos, Noticias y Perfil', async () => {
    const o = await pintar({ ...base, tipo: 'ADMINISTRADOR' });
    expect(o.map((x) => x.texto)).toEqual([
      'flightVuelos',
      'notificationsNoticias',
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
});
