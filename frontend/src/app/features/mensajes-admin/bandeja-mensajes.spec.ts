import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { FilaBandeja, PaginaBandeja } from '../../core/modelos/mensaje';
import { BandejaMensajes } from './bandeja-mensajes';

@Component({ template: 'abierto' })
class Abierto {}

const URL_BANDEJA = `${environment.apiUrl}/admin/mensajes`;

const fila = (n: number, parcial: Partial<FilaBandeja> = {}): FilaBandeja => ({
  id: `m${n}`,
  cliente: { nombre: `Cliente ${n} Gil`, usuario: `cliente.${n}` },
  fechaHora: '2026-11-27T16:20:00.000Z',
  extracto: `Texto del mensaje ${n}`,
  estado: 'PENDIENTE',
  respondidoPor: null,
  ...parcial,
});

const pagina = (elementos: FilaBandeja[], total = elementos.length, num = 1): PaginaBandeja => ({
  elementos,
  total,
  pagina: num,
  tamano: 10,
});

describe('BandejaMensajes (HU-29)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  const el = () => harness.routeNativeElement as HTMLElement;

  async function abrir(url: string, respuesta: PaginaBandeja): Promise<void> {
    await harness.navigateByUrl(url, BandejaMensajes);
    const peticion = http.expectOne((r) => r.url === URL_BANDEJA);
    peticion.flush(respuesta);
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'admin/mensajes', component: BandejaMensajes },
          { path: 'admin/mensajes/:id', component: Abierto },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  it('6.1: pide los pendientes de la página 1 y muestra el rango con el orden', async () => {
    await harness.navigateByUrl('/admin/mensajes', BandejaMensajes);
    const peticion = http.expectOne((r) => r.url === URL_BANDEJA);
    expect(peticion.request.params.get('estado')).toBe('PENDIENTE');
    expect(peticion.request.params.get('pagina')).toBe('1');
    peticion.flush(
      pagina(
        Array.from({ length: 10 }, (_, i) => fila(i + 1)),
        12,
      ),
    );
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(el().querySelector('.rango')?.textContent).toContain(
      'Mostrando 1–10 de 12 · más antiguos primero',
    );
    expect(el().querySelectorAll('a.fila').length).toBe(10);
    expect(el().querySelector('app-paginador-numerado')).not.toBeNull();
  });

  it('cada fila trae nombre, @usuario, fecha en hora de Colombia, extracto e insignia', async () => {
    await abrir('/admin/mensajes', pagina([fila(1)]));
    const f = el().querySelector('a.fila') as HTMLAnchorElement;
    expect(f.querySelector('.fila__nombre')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Cliente 1 Gil',
    );
    expect(f.querySelector('.fila__usuario')?.textContent).toBe('@cliente.1');
    expect(f.querySelector('.fila__fecha')?.textContent).toBe('27/11/2026 · 11:20');
    expect(f.querySelector('.fila__extracto')?.textContent).toContain('Texto del mensaje 1');
    expect(f.querySelector('.insignia--pendiente')?.textContent).toContain('Pendiente');
    expect(f.getAttribute('href')).toBe('/admin/mensajes/m1');
  });

  it('6.2: la pestaña Respondidos viene de la URL y muestra «Respondido por»', async () => {
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos&pagina=2', BandejaMensajes);
    const peticion = http.expectOne((r) => r.url === URL_BANDEJA);
    expect(peticion.request.params.get('estado')).toBe('RESPONDIDO');
    expect(peticion.request.params.get('pagina')).toBe('2');
    peticion.flush(
      pagina([fila(11, { estado: 'RESPONDIDO', respondidoPor: 'Carlos Medina Ruiz' })], 24, 2),
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el().querySelector('.insignia--respondido')?.textContent).toContain('Respondido');
    expect(el().querySelector('.fila__por')?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Respondido por Carlos Medina Ruiz',
    );
    expect(el().querySelector('.rango')?.textContent).toContain('Mostrando 11–20 de 24');
  });

  it('una fila marcada sin respuesta muestra «Marcado como atendido por»', async () => {
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos', BandejaMensajes);
    http
      .expectOne((r) => r.url === URL_BANDEJA)
      .flush(
        pagina([fila(1, { estado: 'RESPONDIDO', respondidoPor: 'Ana Gil', sinRespuesta: true })]),
      );
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el().querySelector('.fila__por')?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Marcado como atendido por Ana Gil',
    );
  });

  it('los nombres largos están completos en el DOM y en el atributo title', async () => {
    const cliente = 'María Fernanda de los Ángeles Rodríguez Hernández de la Torre';
    const admin = 'Administrador Con Un Nombre Realmente Muy Largo Para La Bandeja';
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos', BandejaMensajes);
    http
      .expectOne((r) => r.url === URL_BANDEJA)
      .flush(
        pagina([
          fila(1, {
            cliente: { nombre: cliente, usuario: 'usuario.con.nombre.largo' },
            estado: 'RESPONDIDO',
            respondidoPor: admin,
          }),
        ]),
      );
    await harness.fixture.whenStable();
    harness.detectChanges();
    const nombre = el().querySelector('.fila__nombre');
    expect(nombre?.textContent?.replace(/\s+/g, ' ').trim()).toBe(cliente);
    expect(nombre?.textContent).toBe(cliente);
    expect(nombre?.getAttribute('title')).toBe(cliente);
    expect(el().querySelector('.fila__usuario')?.getAttribute('title')).toBe(
      '@usuario.con.nombre.largo',
    );
    const por = el().querySelector('.fila__por');
    expect(por?.textContent).toBe(`Respondido por ${admin}`);
    expect(por?.getAttribute('title')).toBe(`Respondido por ${admin}`);
  });

  it('solo la palabra larga va en su propio elemento; el resto es texto con sus espacios', async () => {
    const larga = 'Supercalifragilisticoespialidosoextraordinariamentelargo';
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos', BandejaMensajes);
    http
      .expectOne((r) => r.url === URL_BANDEJA)
      .flush(
        pagina([
          fila(1, {
            cliente: { nombre: `Ana ${larga} Luis Mora`, usuario: 'ana' },
            estado: 'RESPONDIDO',
            respondidoPor: `Carlos ${larga}`,
          }),
        ]),
      );
    await harness.fixture.whenStable();
    harness.detectChanges();

    // Lo que lee un lector de pantalla: las palabras sueltas nunca se pegan. Para eso, el espacio
    // entre palabras va dentro de un nodo de texto y nunca hay un nodo de solo espacios.
    const sinPegarse = (contenedor: Element, esperado: string) => {
      expect(contenedor.textContent).toBe(esperado);
      const nodos = Array.from(contenedor.childNodes).filter(
        (n) => n.nodeType !== Node.COMMENT_NODE,
      );
      expect(nodos.some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() === '')).toBe(
        false,
      );
      nodos.forEach((n, i) => {
        if (n.nodeType !== Node.ELEMENT_NODE) {
          return;
        }
        const antes = nodos[i - 1]?.textContent ?? ' ';
        const despues = nodos[i + 1]?.textContent ?? ' ';
        expect(antes.endsWith(' ')).toBe(true);
        expect(despues.startsWith(' ')).toBe(true);
      });
    };
    const nombre = el().querySelector('.fila__nombre')!;
    sinPegarse(nombre, `Ana ${larga} Luis Mora`);
    expect(Array.from(nombre.querySelectorAll('span')).map((p) => p.textContent)).toEqual([larga]);
    expect(nombre.querySelector('span')?.classList).toContain('palabra--larga');
    const por = el().querySelector('.fila__por')!;
    sinPegarse(por, `Respondido por Carlos ${larga}`);
    expect(Array.from(por.querySelectorAll('span')).map((p) => p.textContent)).toEqual([larga]);
  });

  it('un nombre sin palabras largas es un solo texto, sin elementos intermedios', async () => {
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos', BandejaMensajes);
    http
      .expectOne((r) => r.url === URL_BANDEJA)
      .flush(pagina([fila(1, { estado: 'RESPONDIDO', respondidoPor: 'Ana Ruiz' })]));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el().querySelector('.fila__nombre')?.querySelectorAll('*').length).toBe(0);
    expect(el().querySelector('.fila__por')?.querySelectorAll('*').length).toBe(0);
    expect(el().querySelector('.fila__por')?.textContent).toBe('Respondido por Ana Ruiz');
  });

  it('el orden del DOM es cliente, fecha, extracto, estado y quién atendió, fuera de la insignia', async () => {
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos', BandejaMensajes);
    http
      .expectOne((r) => r.url === URL_BANDEJA)
      .flush(
        pagina([
          fila(1, { estado: 'RESPONDIDO', respondidoPor: 'Ana Gil' }),
          fila(2, { estado: 'RESPONDIDO', respondidoPor: 'Ana Gil', sinRespuesta: true }),
        ]),
      );
    await harness.fixture.whenStable();
    harness.detectChanges();
    const filas = Array.from(el().querySelectorAll('a.fila'));
    expect(Array.from(filas[0].children).map((c) => c.className.split(' ')[0])).toEqual([
      'fila__cliente',
      'fila__fecha',
      'fila__extracto',
      'fila__estado',
      'fila__por',
      'mat-icon',
    ]);
    const insignia = (f: Element) => f.querySelector('.fila__estado')!;
    expect(insignia(filas[0]).textContent).toContain('Respondido');
    expect(insignia(filas[0]).textContent).not.toContain('por');
    expect(filas[0].querySelector('.fila__estado .fila__por')).toBeNull();
    expect(filas[0].querySelector('.fila__por')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Respondido por Ana Gil',
    );
    expect(filas[1].querySelector('.fila__por')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Marcado como atendido por Ana Gil',
    );
  });

  it('una fila pendiente no tiene «quién atendió»', async () => {
    await abrir('/admin/mensajes', pagina([fila(1)]));
    expect(el().querySelector('.fila__por')).toBeNull();
    expect(el().querySelector('.fila__estado')?.textContent).toContain('Pendiente');
  });

  it('el subtítulo y el contador dicen el orden de cada pestaña', async () => {
    await abrir('/admin/mensajes', pagina([fila(1)], 12));
    expect(el().querySelector('.subtitulo-pagina')?.textContent).toContain(
      'Mensajes de los clientes, del más antiguo al más reciente.',
    );
    expect(el().querySelector('.rango')?.textContent).toContain('· más antiguos primero');
    await abrir(
      '/admin/mensajes?estado=respondidos',
      pagina([fila(1, { estado: 'RESPONDIDO', respondidoPor: 'Ana Gil' })], 12),
    );
    expect(el().querySelector('.subtitulo-pagina')?.textContent).toContain(
      'Mensajes respondidos, del más reciente al más antiguo.',
    );
    expect(el().querySelector('.rango')?.textContent).toContain(
      'Mostrando 1–10 de 12 · más recientes primero',
    );
    expect(el().querySelector('.rango')?.textContent).not.toContain('más antiguos');
  });

  it('la fecha de cada fila sigue siendo la del mensaje, también en respondidos', async () => {
    await abrir(
      '/admin/mensajes?estado=respondidos',
      pagina([fila(1, { estado: 'RESPONDIDO', respondidoPor: 'Ana Gil' })]),
    );
    expect(el().querySelector('.fila__fecha')?.textContent).toBe('27/11/2026 · 11:20');
  });

  it('un estado o una página no válidos son Pendientes y la página 1', async () => {
    await harness.navigateByUrl('/admin/mensajes?estado=otro&pagina=abc', BandejaMensajes);
    const peticion = http.expectOne((r) => r.url === URL_BANDEJA);
    expect(peticion.request.params.get('estado')).toBe('PENDIENTE');
    expect(peticion.request.params.get('pagina')).toBe('1');
    peticion.flush(pagina([]));
  });

  it('6.8: sin pendientes muestra el vacío con «Ver respondidos», que cambia la pestaña en la URL', async () => {
    await abrir('/admin/mensajes', pagina([]));
    expect(el().querySelector('.vacio__titulo')?.textContent).toContain(
      'No hay mensajes pendientes',
    );
    const ver = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ver respondidos'),
    ) as HTMLButtonElement;
    ver.click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/admin/mensajes?estado=respondidos');
    const peticion = http.expectOne((r) => r.url === URL_BANDEJA);
    expect(peticion.request.params.get('estado')).toBe('RESPONDIDO');
    peticion.flush(pagina([]));
  });

  it('sin respondidos muestra «Aún no hay mensajes respondidos»', async () => {
    await harness.navigateByUrl('/admin/mensajes?estado=respondidos', BandejaMensajes);
    http.expectOne((r) => r.url === URL_BANDEJA).flush(pagina([]));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el().querySelector('.vacio__titulo')?.textContent).toContain(
      'Aún no hay mensajes respondidos',
    );
  });

  it('el paginador cambia la página en la URL y vuelve a pedir la bandeja', async () => {
    await abrir(
      '/admin/mensajes',
      pagina(
        Array.from({ length: 10 }, (_, i) => fila(i + 1)),
        25,
      ),
    );
    const siguiente = Array.from(el().querySelectorAll('app-paginador-numerado button')).find((b) =>
      b.textContent?.includes('Siguiente'),
    ) as HTMLButtonElement;
    siguiente.click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/admin/mensajes?pagina=2');
    const peticion = http.expectOne((r) => r.url === URL_BANDEJA);
    expect(peticion.request.params.get('pagina')).toBe('2');
    peticion.flush(pagina([fila(11)], 25, 2));
  });

  it('una página fuera de rango con mensajes vuelve a la primera', async () => {
    await harness.navigateByUrl('/admin/mensajes?pagina=5', BandejaMensajes);
    http.expectOne((r) => r.url === URL_BANDEJA).flush(pagina([], 12, 5));
    await harness.fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    expect(router.url).toBe('/admin/mensajes');
    http.expectOne((r) => r.url === URL_BANDEJA).flush(pagina([fila(1)], 12, 1));
  });

  it('un error de red muestra el aviso con «Reintentar»', async () => {
    await harness.navigateByUrl('/admin/mensajes', BandejaMensajes);
    http.expectOne((r) => r.url === URL_BANDEJA).error(new ProgressEvent('error'), { status: 0 });
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el().querySelector('app-aviso')?.textContent).toContain(
      'No hay conexión con el servidor.',
    );
    const reintentar = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reintentar'),
    ) as HTMLButtonElement;
    reintentar.click();
    http.expectOne((r) => r.url === URL_BANDEJA).flush(pagina([fila(1)]));
  });
});
