import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UsuarioActual } from '../modelos/usuario';
import { SesionService } from '../sesion/sesion.service';
import { abrirMensajesGuard } from './abrir-mensajes.guard';
import { PanelMensajesService } from './panel-mensajes.service';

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

describe('abrirMensajesGuard (criterio 5.8)', () => {
  let sesion: SesionService;
  let panel: PanelMensajesService;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'iniciar-sesion', component: Pagina },
          { path: '', component: Pagina },
          { path: 'admin/vuelos', component: Pagina },
          { path: 'mensajes', canActivate: [abrirMensajesGuard], children: [] },
        ]),
      ],
    });
    sesion = TestBed.inject(SesionService);
    panel = TestBed.inject(PanelMensajesService);
    harness = await RouterTestingHarness.create();
  });

  it('con sesión de cliente abre el panel y redirige al inicio', async () => {
    sesion.usuario.set(base);
    await harness.navigateByUrl('/mensajes');
    expect(TestBed.inject(Router).url).toBe('/');
    expect(panel.abierto()).toBe(true);
    expect(panel.origen).toBeNull();
  });

  it('sin sesión va a iniciar sesión, guarda /mensajes y no abre el panel', async () => {
    await harness.navigateByUrl('/mensajes');
    expect(TestBed.inject(Router).url).toBe('/iniciar-sesion');
    expect(sesion.volverTrasEntrar()).toBe('/mensajes');
    expect(panel.abierto()).toBe(false);
  });

  it('un administrador va a su inicio y el panel sigue cerrado', async () => {
    sesion.usuario.set({ ...base, tipo: 'ADMINISTRADOR' });
    await harness.navigateByUrl('/mensajes');
    expect(TestBed.inject(Router).url).toBe('/admin/vuelos');
    expect(panel.abierto()).toBe(false);
  });
});
