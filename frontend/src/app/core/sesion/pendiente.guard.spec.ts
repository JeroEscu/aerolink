import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UsuarioActual } from '../modelos/usuario';
import { pendienteGuard } from './pendiente.guard';
import { SesionService } from './sesion.service';

@Component({ template: 'página' })
class Pagina {}

const pendiente: UsuarioActual = {
  id: 'u1',
  usuario: null,
  correo: 'nuevo@aerolink.com',
  tipo: 'ADMINISTRADOR',
  estado: 'PENDIENTE_REGISTRO',
  nombres: null,
  apellidos: null,
  imagenPerfil: null,
};

describe('pendienteGuard', () => {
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
          { path: 'cliente', component: Pagina },
          { path: 'panel-administrador', component: Pagina },
          { path: 'administradores', component: Pagina },
          { path: 'completar-registro', component: Pagina, canActivate: [pendienteGuard] },
        ]),
      ],
    });
    sesion = TestBed.inject(SesionService);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => localStorage.clear());

  it('deja pasar al administrador pendiente', async () => {
    sesion.usuario.set(pendiente);
    await harness.navigateByUrl('/completar-registro');
    expect(url()).toBe('/completar-registro');
  });

  it('sin sesión va a iniciar sesión', async () => {
    await harness.navigateByUrl('/completar-registro');
    expect(url()).toBe('/iniciar-sesion');
  });

  it('un administrador activo va a su panel', async () => {
    sesion.usuario.set({ ...pendiente, estado: 'ACTIVO', usuario: 'ana.p' });
    await harness.navigateByUrl('/completar-registro');
    expect(url()).toBe('/panel-administrador');
  });

  it('un cliente va a su inicio', async () => {
    sesion.usuario.set({ ...pendiente, tipo: 'CLIENTE', estado: 'ACTIVO', usuario: 'ana.p' });
    await harness.navigateByUrl('/completar-registro');
    expect(url()).toBe('/cliente');
  });

  it('root va a la página de administradores', async () => {
    sesion.usuario.set({ ...pendiente, tipo: 'ROOT', estado: 'ACTIVO', usuario: 'root' });
    await harness.navigateByUrl('/completar-registro');
    expect(url()).toBe('/administradores');
  });
});
