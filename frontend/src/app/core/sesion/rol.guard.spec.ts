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
          { path: '', component: Pagina },
          { path: 'iniciar-sesion', component: Pagina },
          { path: 'cliente', component: Pagina, canActivate: [rolGuard('CLIENTE')] },
          {
            path: 'panel-administrador',
            component: Pagina,
            canActivate: [rolGuard('ADMINISTRADOR')],
          },
          { path: 'completar-registro', component: Pagina },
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
    await harness.navigateByUrl('/cliente');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
  });

  it('deja pasar al rol autorizado', async () => {
    sesion.usuario.set(base);
    await harness.navigateByUrl('/cliente');
    expect(TestBed.inject(Router).url).toBe('/cliente');
  });

  it('un cliente que entra al panel del administrador va a su inicio', async () => {
    sesion.usuario.set(base);
    await harness.navigateByUrl('/panel-administrador');
    expect(TestBed.inject(Router).url).toBe('/cliente');
  });

  it('un administrador que entra al inicio del cliente va a su panel', async () => {
    sesion.usuario.set({ ...base, tipo: 'ADMINISTRADOR' });
    await harness.navigateByUrl('/cliente');
    expect(TestBed.inject(Router).url).toBe('/panel-administrador');
  });

  it('un administrador pendiente no entra al panel y va a completar su registro', async () => {
    sesion.usuario.set({
      ...base,
      tipo: 'ADMINISTRADOR',
      estado: 'PENDIENTE_REGISTRO',
      usuario: null,
    });
    await harness.navigateByUrl('/panel-administrador');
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
    expect(TestBed.inject(Router).url).toBe('/cliente');
  });

  it('un administrador pendiente no entra a /perfil', async () => {
    sesion.usuario.set({ ...base, tipo: 'ADMINISTRADOR', estado: 'PENDIENTE_REGISTRO' });
    await harness.navigateByUrl('/perfil');
    expect(TestBed.inject(Router).url).toBe('/completar-registro');
  });
});
