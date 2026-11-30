import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UsuarioActual } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { recomendacionesGuard } from './recomendaciones.guard';

@Component({ template: 'página' })
class Pagina {}

const cliente: UsuarioActual = {
  id: 'u1',
  usuario: 'ana.p',
  correo: 'ana@correo.com',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
  nombres: 'Ana',
  apellidos: 'Pérez',
  imagenPerfil: null,
};

describe('recomendacionesGuard', () => {
  let sesion: SesionService;
  let harness: RouterTestingHarness;
  const url = () => TestBed.inject(Router).url;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Pagina },
          { path: 'iniciar-sesion', component: Pagina },
          { path: 'recomendaciones', component: Pagina, canActivate: [recomendacionesGuard] },
          { path: 'admin/vuelos', component: Pagina },
          { path: 'administradores', component: Pagina },
          { path: 'completar-registro', component: Pagina },
        ]),
      ],
    });
    sesion = TestBed.inject(SesionService);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => localStorage.clear());

  it('el cliente entra', async () => {
    sesion.usuario.set(cliente);
    await harness.navigateByUrl('/recomendaciones');
    expect(url()).toBe('/recomendaciones');
  });

  it('el visitante va al inicio, no a iniciar sesión (P10b)', async () => {
    await harness.navigateByUrl('/recomendaciones');
    expect(url()).toBe('/');
  });

  it('el administrador va a su inicio', async () => {
    sesion.usuario.set({ ...cliente, tipo: 'ADMINISTRADOR' });
    await harness.navigateByUrl('/recomendaciones');
    expect(url()).toBe('/admin/vuelos');
  });

  it('root va a su inicio', async () => {
    sesion.usuario.set({ ...cliente, tipo: 'ROOT' });
    await harness.navigateByUrl('/recomendaciones');
    expect(url()).toBe('/administradores');
  });

  it('un cliente con el registro pendiente va a completarlo', async () => {
    sesion.usuario.set({ ...cliente, estado: 'PENDIENTE_REGISTRO' });
    await harness.navigateByUrl('/recomendaciones');
    expect(url()).toBe('/completar-registro');
  });
});
