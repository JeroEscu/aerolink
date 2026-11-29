import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { UsuarioActual } from '../../core/modelos/usuario';
import { CLAVE_TOKEN, SesionService } from '../../core/sesion/sesion.service';
import { BarraSuperior } from './barra-superior';

const cliente: UsuarioActual = {
  id: 'u1',
  usuario: 'ana.p',
  correo: 'ana@correo.com',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
  nombres: 'Camila',
  apellidos: 'Restrepo Gómez',
  imagenPerfil: null,
};

describe('BarraSuperior', () => {
  let sesion: SesionService;
  let fixture: ComponentFixture<BarraSuperior>;
  let navegar: ReturnType<typeof vi.spyOn>;
  let http: HttpTestingController;

  const el = () => fixture.nativeElement as HTMLElement;
  const botonCerrar = () =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cerrar sesión'),
    );

  async function pintar(usuario: UsuarioActual | null): Promise<void> {
    sesion.usuario.set(usuario);
    fixture = TestBed.createComponent(BarraSuperior);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    sesion = TestBed.inject(SesionService);
    http = TestBed.inject(HttpTestingController);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => localStorage.clear());

  it('visitante: logotipo y los botones «Iniciar sesión» y «Registrarse»', async () => {
    await pintar(null);
    expect(el().querySelector('img[alt="Aerolink"]')).toBeTruthy();
    expect(botonCerrar()).toBeUndefined();
    expect(el().querySelector('.barra__nombre')).toBeNull();
    const enlaces = Array.from(el().querySelectorAll<HTMLAnchorElement>('a.barra__accion'));
    expect(enlaces.map((a) => a.textContent?.trim())).toEqual(['Iniciar sesión', 'Registrarse']);
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/iniciar-sesion', '/registro']);
  });

  it('el recorrido de reserva mantiene resaltada «Buscar vuelos» (DESIGN.md §7.3)', async () => {
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/reservar/viajeros?ida=1001');
    await pintar(cliente);
    const afines = Array.from(el().querySelectorAll('nav a.barra__enlace--afin')).map((a) =>
      a.textContent?.trim(),
    );
    expect(afines).toEqual(['Buscar vuelos']);
  });

  it('fuera del recorrido de reserva ninguna opción lleva la marca de afín', async () => {
    await pintar(cliente);
    expect(el().querySelector('nav a.barra__enlace--afin')).toBeNull();
  });

  it('con sesión no muestra los botones de visitante', async () => {
    await pintar(cliente);
    expect(el().querySelector('a.barra__accion')).toBeNull();
  });

  it.each([
    ['cliente', { tipo: 'CLIENTE' }, '/perfil', 'Editar perfil: Camila R.'],
    ['administrador', { tipo: 'ADMINISTRADOR' }, '/perfil', 'Editar perfil: Camila R.'],
  ] as const)(
    '%s: nombre «Camila R.», iniciales, enlace y aria-label',
    async (_nombre, parcial, href, etiqueta) => {
      await pintar({ ...cliente, ...parcial });
      expect(el().querySelector('img[alt="Aerolink"]')).toBeTruthy();
      expect(el().querySelector('.barra__nombre')?.textContent).toContain('Camila R.');
      expect(el().querySelector('.avatar__iniciales')?.textContent).toBe('CR');
      const enlace = el().querySelector<HTMLAnchorElement>('a.barra__perfil');
      expect(enlace?.getAttribute('href')).toBe(href);
      expect(enlace?.getAttribute('aria-label')).toBe(etiqueta);
      expect(botonCerrar()).toBeTruthy();
    },
  );

  it('root: ve «Mi cuenta», y el enlace lleva a /cuenta', async () => {
    await pintar({
      ...cliente,
      tipo: 'ROOT',
      usuario: 'root',
      nombres: null,
      apellidos: null,
    });
    expect(el().querySelector('.barra__nombre')?.textContent).toContain('Mi cuenta');
    expect(el().querySelector('.avatar__iniciales')).toBeNull();
    const enlace = el().querySelector<HTMLAnchorElement>('a.barra__perfil');
    expect(enlace?.getAttribute('href')).toBe('/cuenta');
    // B8.7: el nombre accesible incluye el texto visible.
    expect(enlace?.getAttribute('aria-label')).toContain('Mi cuenta');
  });

  const enlacesDeMenu = () =>
    Array.from(el().querySelectorAll<HTMLAnchorElement>('nav a.barra__enlace')).map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);

  it.each([
    [
      'visitante',
      null,
      [
        ['Buscar vuelos', '/vuelos'],
        ['Noticias', '/noticias'],
        ['Check-in', '/check-in'],
      ],
    ],
    [
      'cliente',
      { tipo: 'CLIENTE' },
      [
        ['Buscar vuelos', '/vuelos'],
        ['Noticias', '/noticias'],
        ['Check-in', '/check-in'],
        ['Mis viajes', '/mis-viajes'],
        ['Billetera', '/billetera'],
        ['Carrito', '/carrito'],
      ],
    ],
    [
      'administrador',
      { tipo: 'ADMINISTRADOR' },
      [
        ['Vuelos', '/admin/vuelos'],
        ['Noticias', '/noticias'],
        ['Mensajes', '/admin/mensajes'],
      ],
    ],
    [
      'root',
      { tipo: 'ROOT', usuario: 'root', nombres: null, apellidos: null },
      [
        ['Administradores', '/administradores'],
        ['Buscar vuelos', '/vuelos'],
        ['Noticias', '/noticias'],
      ],
    ],
  ] as const)('menú de escritorio (AP-V4): %s', async (_nombre, parcial, esperado) => {
    await pintar(parcial === null ? null : ({ ...cliente, ...parcial } as UsuarioActual));
    expect(enlacesDeMenu()).toEqual(esperado);
  });

  it('T21: el cliente tiene el icono de «Check-in» arriba (se ve solo en móvil); los demás no', async () => {
    await pintar({ ...cliente, tipo: 'CLIENTE' });
    const icono = el().querySelector<HTMLAnchorElement>('a.barra__icono');
    expect(icono?.getAttribute('href')).toBe('/check-in');
    expect(icono?.getAttribute('aria-label')).toBe('Check-in');
    fixture.destroy();
    await pintar(null);
    expect(el().querySelector('a.barra__icono')).toBeNull();
  });

  describe('contador del carrito (C10)', () => {
    const urlCantidad = `${environment.apiUrl}/carrito/cantidad`;
    const enlaceCarrito = () => el().querySelector<HTMLAnchorElement>('nav a[href="/carrito"]')!;
    const enlaceMovil = () => el().querySelector<HTMLAnchorElement>('a.barra__carrito');

    async function conCantidad(n: number): Promise<void> {
      await pintar(cliente);
      http.expectOne(urlCantidad).flush({ cantidad: n });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }

    it('con 2 vuelos muestra «2» y su nombre accesible es «Carrito, 2 vuelos»', async () => {
      await conCantidad(2);
      expect(enlaceCarrito().querySelector('.barra__contador')?.textContent?.trim()).toBe('2');
      expect(enlaceCarrito().getAttribute('aria-label')).toBe('Carrito, 2 vuelos');
      expect(enlaceMovil()?.getAttribute('aria-label')).toBe('Carrito, 2 vuelos');
    });

    it('con 10 vuelos muestra «10»; con 1, «Carrito, 1 vuelo»', async () => {
      await conCantidad(10);
      expect(enlaceCarrito().querySelector('.barra__contador')?.textContent?.trim()).toBe('10');
      TestBed.inject(ContadorCarritoService).fijar(1);
      await fixture.whenStable();
      expect(enlaceCarrito().getAttribute('aria-label')).toBe('Carrito, 1 vuelo');
    });

    it('vacío no muestra contador y el nombre es «Carrito»', async () => {
      await conCantidad(0);
      expect(el().querySelector('.barra__contador')).toBeNull();
      expect(enlaceCarrito().getAttribute('aria-label')).toBe('Carrito');
    });

    it('el visitante, el administrador y root no ven el carrito ni lo consultan', async () => {
      for (const parcial of [null, { tipo: 'ADMINISTRADOR' }, { tipo: 'ROOT' }] as const) {
        await pintar(parcial === null ? null : ({ ...cliente, ...parcial } as UsuarioActual));
        expect(el().querySelector('a[href="/carrito"]')).toBeNull();
        expect(enlaceMovil()).toBeNull();
      }
      http.expectNone(urlCantidad);
    });

    it('el menor ve el mismo menú (J5)', async () => {
      await conCantidad(1);
      expect(enlaceCarrito()).toBeTruthy();
    });
  });

  describe('contador de mensajes pendientes del administrador (HU-29)', () => {
    const urlPendientes = `${environment.apiUrl}/admin/mensajes/pendientes`;
    const admin = { ...cliente, tipo: 'ADMINISTRADOR' } as UsuarioActual;
    const enlace = () => el().querySelector<HTMLAnchorElement>('nav a[href="/admin/mensajes"]')!;

    async function conPendientes(n: number): Promise<void> {
      await pintar(admin);
      http.expectOne(urlPendientes).flush({ cantidad: n });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }

    it('con 3 pendientes muestra «3» y el nombre accesible «Mensajes, 3 pendientes»', async () => {
      await conPendientes(3);
      expect(enlace().querySelector('.barra__contador')?.textContent?.trim()).toBe('3');
      expect(enlace().getAttribute('aria-label')).toBe('Mensajes, 3 pendientes');
    });

    it('con 1 pendiente usa el singular', async () => {
      await conPendientes(1);
      expect(enlace().getAttribute('aria-label')).toBe('Mensajes, 1 pendiente');
    });

    it('sin pendientes no muestra contador y el nombre es «Mensajes» (HU29-V7)', async () => {
      await conPendientes(0);
      expect(enlace().querySelector('.barra__contador')).toBeNull();
      expect(enlace().getAttribute('aria-label')).toBe('Mensajes');
    });

    it('el contador no se mezcla con el del carrito', async () => {
      await conPendientes(5);
      http.expectNone(`${environment.apiUrl}/carrito/cantidad`);
      expect(el().querySelectorAll('.barra__contador').length).toBe(1);
    });

    it('el visitante, el cliente, root y el administrador pendiente no consultan los pendientes', async () => {
      for (const parcial of [
        null,
        { tipo: 'CLIENTE' },
        { tipo: 'ROOT' },
        { tipo: 'ADMINISTRADOR', estado: 'PENDIENTE_REGISTRO' },
      ] as const) {
        await pintar(parcial === null ? null : ({ ...cliente, ...parcial } as UsuarioActual));
      }
      http.expectNone(urlPendientes);
    });
  });

  it('el administrador pendiente no ve opciones de menú, solo «Cerrar sesión»', async () => {
    await pintar({
      ...cliente,
      tipo: 'ADMINISTRADOR',
      estado: 'PENDIENTE_REGISTRO',
      usuario: null,
    });
    expect(el().querySelector('nav')).toBeNull();
    expect(botonCerrar()).toBeTruthy();
  });

  it('el logotipo lleva a / y, al administrador pendiente, a completar su registro', async () => {
    await pintar(cliente);
    expect(el().querySelector('a.barra__marca')?.getAttribute('href')).toBe('/');
    await pintar({
      ...cliente,
      tipo: 'ADMINISTRADOR',
      estado: 'PENDIENTE_REGISTRO',
      usuario: null,
    });
    expect(el().querySelector('a.barra__marca')?.getAttribute('href')).toBe('/completar-registro');
  });

  it('con imagen se ve la imagen y no las iniciales', async () => {
    await pintar({ ...cliente, imagenPerfil: 'http://x/a.png' });
    expect(el().querySelector('app-avatar img')?.getAttribute('src')).toBe('http://x/a.png');
    expect(el().querySelector('.avatar__iniciales')).toBeNull();
  });

  it('con una imagen rota vuelve a las iniciales', async () => {
    await pintar({ ...cliente, imagenPerfil: 'http://x/rota.png' });
    el().querySelector('app-avatar img')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(el().querySelector('app-avatar img')).toBeNull();
    expect(el().querySelector('.avatar__iniciales')?.textContent).toBe('CR');
  });

  it('administrador pendiente: solo «Cerrar sesión», sin usuario provisional', async () => {
    await pintar({
      ...cliente,
      tipo: 'ADMINISTRADOR',
      estado: 'PENDIENTE_REGISTRO',
      usuario: null,
    });
    expect(botonCerrar()).toBeTruthy();
    expect(el().querySelector('.barra__perfil')).toBeNull();
  });

  it('«Cerrar sesión» borra el token y navega a iniciar sesión', async () => {
    sesion.guardarToken('abc');
    await pintar(cliente);
    botonCerrar()?.click();
    await fixture.whenStable();
    expect(localStorage.getItem(CLAVE_TOKEN)).toBeNull();
    expect(sesion.token()).toBeNull();
    expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    expect(botonCerrar()).toBeUndefined();
  });
});
