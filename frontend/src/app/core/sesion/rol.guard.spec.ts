import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UsuarioActual } from '../modelos/usuario';
import { rolGuard } from './rol.guard';
import { SesionService } from './sesion.service';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

@Component({ template: 'página' })
class Pagina {}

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

describe('rolGuard', () => {
  let sesion: SesionService;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'iniciar-sesion', component: Pagina },
          { path: '', component: Pagina, canActivate: [rolGuard('CLIENTE')] },
          {
            path: 'admin/vuelos',
            component: Pagina,
            canActivate: [rolGuard('ADMINISTRADOR')],
          },
          { path: 'completar-registro', component: Pagina },
          {
            path: 'mis-viajes/:id/solucion',
            component: Pagina,
            canActivate: [rolGuard('CLIENTE')],
          },
          {
            path: 'perfil',
            component: Pagina,
            canActivate: [rolGuard('CLIENTE', 'ADMINISTRADOR')],
          },
          { path: 'cuenta', component: Pagina, canActivate: [rolGuard('ROOT')] },
          { path: 'administradores', component: Pagina },
        ]),
      ],
    });
    sesion = TestBed.inject(SesionService);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => localStorage.clear());

  it('sin sesión redirige a iniciar sesión', async () => {
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
  });

  it('sin sesión guarda la página pedida para volver tras entrar', async () => {
    const id = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
    await harness.navigateByUrl(`/mis-viajes/${id}/solucion`);
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    expect(sesion.volverTrasEntrar()).toBe(`/mis-viajes/${id}/solucion`);
    // Al entrar como cliente vuelve a esa página.
    sesion.usuario.set(base);
    expect(sesion.rutaTrasEntrar()).toBe(`/mis-viajes/${id}/solucion`);
  });

  it('con sesión de otro rol no guarda nada', async () => {
    sesion.usuario.set({ ...base, tipo: 'ADMINISTRADOR' });
    await harness.navigateByUrl('/');
    expect(sesion.volverTrasEntrar()).toBeNull();
  });

  it('deja pasar al rol autorizado', async () => {
    sesion.usuario.set(base);
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('un cliente que entra al panel del administrador va a su inicio', async () => {
    sesion.usuario.set(base);
    await harness.navigateByUrl('/admin/vuelos');
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('un administrador que entra al inicio del cliente va a su panel', async () => {
    sesion.usuario.set({ ...base, tipo: 'ADMINISTRADOR' });
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/admin/vuelos');
  });

  it('un administrador pendiente no entra al panel y va a completar su registro', async () => {
    sesion.usuario.set({
      ...base,
      tipo: 'ADMINISTRADOR',
      estado: 'PENDIENTE_REGISTRO',
      usuario: null,
    });
    await harness.navigateByUrl('/admin/vuelos');
    expect(TestBed.inject(Router).url).toBe('/completar-registro');
  });

  it.each(['CLIENTE', 'ADMINISTRADOR'] as const)('%s entra a /perfil', async (tipo) => {
    sesion.usuario.set({ ...base, tipo });
    await harness.navigateByUrl('/perfil');
    expect(TestBed.inject(Router).url).toBe('/perfil');
  });

  it('root entra a /cuenta', async () => {
    sesion.usuario.set({ ...base, tipo: 'ROOT' });
    await harness.navigateByUrl('/cuenta');
    expect(TestBed.inject(Router).url).toBe('/cuenta');
  });

  it('root en /perfil va a su inicio', async () => {
    sesion.usuario.set({ ...base, tipo: 'ROOT' });
    await harness.navigateByUrl('/perfil');
    expect(TestBed.inject(Router).url).toBe('/administradores');
  });

  it('un cliente en /cuenta va a su inicio', async () => {
    sesion.usuario.set(base);
    await harness.navigateByUrl('/cuenta');
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('un administrador pendiente no entra a /perfil', async () => {
    sesion.usuario.set({ ...base, tipo: 'ADMINISTRADOR', estado: 'PENDIENTE_REGISTRO' });
    await harness.navigateByUrl('/perfil');
    expect(TestBed.inject(Router).url).toBe('/completar-registro');
  });
});
