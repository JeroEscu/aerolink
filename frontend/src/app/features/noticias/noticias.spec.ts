import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { vi } from 'vitest';
import { Noticia, PaginaNoticias } from '../../core/modelos/noticia';
import { NoticiasApiService } from '../../core/noticias/noticias-api.service';
import { Noticias } from './noticias';

function noticia(parcial: Partial<Noticia> & Pick<Noticia, 'id'>): Noticia {
  return {
    tipo: 'VUELO',
    titulo: 'Nuevo vuelo Medellín → Bogotá',
    codigoVuelo: 1028,
    tipoVuelo: 'NACIONAL',
    origen: 'Medellín',
    destino: 'Bogotá',
    salida: {
      instante: '2026-11-18T11:40:00.000Z',
      fecha: '18/11/2026',
      hora: '06:40',
      ciudad: 'Medellín',
      zona: 'UTC-5',
    },
    fechaPublicacion: '28/10/2026 09:40',
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    precio: { costo: '205000', precioFinal: '205000', porcentaje: null },
    motivo: null,
    ...parcial,
  };
}

const pagina = (elementos: Noticia[], total = elementos.length, numero = 1): PaginaNoticias => ({
  elementos,
  total,
  pagina: numero,
  tamano: 10,
});

describe('Noticias', () => {
  let fixture: ComponentFixture<Noticias>;
  const listar = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  type Respuesta = (pagina: number, tipo: string | null) => Promise<PaginaNoticias>;

  async function abrir(
    inicial: PaginaNoticias | Error | Respuesta,
    url = '/',
    antes?: (router: Router) => void,
  ) {
    listar.mockReset();
    if (typeof inicial === 'function') {
      listar.mockImplementation(inicial);
    } else if (inicial instanceof Error) {
      listar.mockRejectedValue(inicial);
    } else {
      listar.mockResolvedValue(inicial);
    }
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NoticiasApiService, useValue: { listar } }],
    });
    antes?.(TestBed.inject(Router));
    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(Noticias);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function esperar() {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const botonesFiltro = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('.filtro button.mat-button-toggle-button'));

  it('muestra encabezado, las cuatro pestañas, una tarjeta por noticia y el contador (criterio 1)', async () => {
    await abrir(pagina([noticia({ id: 'a' }), noticia({ id: 'b' })], 27));
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(texto()).toContain('Nuevos vuelos, promociones y avisos de Aerolink');
    expect(botonesFiltro().map((b) => b.textContent?.trim())).toEqual([
      'Todas',
      'Nuevos vuelos',
      'Promociones',
      'Avisos',
    ]);
    expect(el().querySelectorAll('li app-tarjeta-noticia').length).toBe(2);
    expect(el().querySelector('.rango')?.textContent).toContain(
      'Mostrando 1–10 de 27 · más recientes primero',
    );
    expect(listar).toHaveBeenCalledWith(1, null);
  });

  it('muestra el paginador numerado; cambiar de página pide la siguiente conservando el filtro', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27), '/?tipo=promociones');
    expect(
      Array.from(el().querySelectorAll('.paginador__pagina')).map((b) => b.textContent?.trim()),
    ).toEqual(['1', '2', '3']);
    listar.mockResolvedValue(pagina([noticia({ id: 'z' })], 27, 3));
    el().querySelectorAll<HTMLButtonElement>('.paginador__pagina')[2].click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/?tipo=promociones&pagina=3');
    expect(listar).toHaveBeenLastCalledWith(3, 'PROMOCION');
    expect(el().querySelector('.rango')?.textContent).toContain('Mostrando 21–27 de 27');
  });

  it('la última página muestra el rango parcial', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27, 3), '/?pagina=3');
    expect(el().querySelector('.rango')?.textContent).toContain('Mostrando 21–27 de 27');
  });

  it.each([
    ['vuelos', 'VUELO'],
    ['promociones', 'PROMOCION'],
    ['avisos', 'CANCELACION'],
  ])('criterio 3: ?tipo=%s llama a la API con %s y marca la pestaña', async (url, api) => {
    await abrir(pagina([noticia({ id: 'a' })]), `/?tipo=${url}`);
    expect(listar).toHaveBeenCalledWith(1, api);
    const activa = botonesFiltro().filter((b) => b.getAttribute('aria-checked') === 'true');
    expect(activa.length).toBe(1);
    expect(activa[0].textContent?.trim()).toBe(
      { vuelos: 'Nuevos vuelos', promociones: 'Promociones', avisos: 'Avisos' }[url],
    );
  });

  it('un tipo desconocido en la URL es Todas', async () => {
    await abrir(pagina([noticia({ id: 'a' })]), '/?tipo=otro');
    expect(listar).toHaveBeenCalledWith(1, null);
    expect(
      botonesFiltro()
        .find((b) => b.getAttribute('aria-checked') === 'true')
        ?.textContent?.trim(),
    ).toBe('Todas');
  });

  it('cambiar el filtro vuelve a la página 1, pone el tipo en la URL y lleva el foco a la lista', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27, 3), '/?pagina=3');
    listar.mockResolvedValue(pagina([noticia({ id: 'p', tipo: 'PROMOCION' })]));
    botonesFiltro()[2].click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/?tipo=promociones');
    expect(listar).toHaveBeenLastCalledWith(1, 'PROMOCION');
    expect(document.activeElement).toBe(el().querySelector('h2.solo-lectores'));
    botonesFiltro()[0].click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/');
    expect(listar).toHaveBeenLastCalledWith(1, null);
  });

  it('el estado hacia la ficha incluye el tipo y la página', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27, 2), '/?tipo=avisos&pagina=2');
    const enlace = fixture.debugElement.query(By.css('a.tarjeta__ver'));
    expect(enlace.injector.get(RouterLink).state).toEqual({
      volverA: '/noticias?tipo=avisos&pagina=2',
    });
  });

  it('sin filtro ni página el estado es /noticias; solo con tipo, sin pagina', async () => {
    await abrir(pagina([noticia({ id: 'a' })]));
    let enlace = fixture.debugElement.query(By.css('a.tarjeta__ver'));
    expect(enlace.injector.get(RouterLink).state).toEqual({ volverA: '/noticias' });
    TestBed.resetTestingModule();
    await abrir(pagina([noticia({ id: 'a' })]), '/?tipo=vuelos');
    enlace = fixture.debugElement.query(By.css('a.tarjeta__ver'));
    expect(enlace.injector.get(RouterLink).state).toEqual({ volverA: '/noticias?tipo=vuelos' });
  });

  it('un valor no válido de pagina se trata como la 1', async () => {
    for (const url of ['/?pagina=abc', '/?pagina=0', '/?pagina=-3', '/?pagina=2.5']) {
      TestBed.resetTestingModule();
      await abrir(pagina([noticia({ id: 'a' })], 27), url);
      expect(listar).toHaveBeenLastCalledWith(1, null);
    }
  });

  it('Todas sin noticias conserva «Aún no hay noticias» sin botón', async () => {
    await abrir(pagina([]));
    expect(el().querySelector('.vacio')?.textContent).toContain('Aún no hay noticias');
    expect(el().querySelector('.vacio button')).toBeNull();
  });

  it.each([
    ['vuelos', 'No hay nuevos vuelos por ahora', 'un vuelo nuevo'],
    ['promociones', 'No hay promociones por ahora', 'una promoción vigente'],
    ['avisos', 'No hay avisos por ahora', 'un aviso'],
  ])('criterio 6: ?tipo=%s vacío muestra «%s»', async (url, titulo, fragmento) => {
    await abrir(pagina([]), `/?tipo=${url}`);
    const vacio = el().querySelector('.vacio')!;
    expect(vacio.textContent).toContain(titulo);
    expect(vacio.textContent).toContain(fragmento);
    expect(vacio.textContent).toContain('Mientras tanto, revisa todas las noticias.');
    expect(el().querySelector('.paginador__pagina')).toBeNull();
  });

  it('«Ver todas» quita el filtro y la página', async () => {
    await abrir(pagina([]), '/?tipo=promociones&pagina=4');
    listar.mockResolvedValue(pagina([noticia({ id: 'a' })]));
    const boton = Array.from(el().querySelectorAll<HTMLButtonElement>('.vacio button')).find((b) =>
      b.textContent?.includes('Ver todas'),
    )!;
    boton.click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/');
    expect(listar).toHaveBeenLastCalledWith(1, null);
    expect(el().querySelectorAll('app-tarjeta-noticia').length).toBe(1);
  });

  it('si falla, muestra el error con «Reintentar»', async () => {
    await abrir(new Error('x'));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    listar.mockResolvedValue(pagina([noticia({ id: 'a' })]));
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await esperar();
    expect(el().querySelectorAll('app-tarjeta-noticia').length).toBe(1);
  });

  describe('página que no existe', () => {
    /** Como el backend: pasada la última página, la lista llega vacía con el total real. */
    const conTotal =
      (total: number): Respuesta =>
      (numero) =>
        Promise.resolve(
          numero > Math.max(1, Math.ceil(total / 10))
            ? pagina([], total, numero)
            : pagina([noticia({ id: 'a' })], total, numero),
        );

    it('pagina=99 con 26 noticias pasa a la 3, reemplaza la URL y no pinta un contador imposible', async () => {
      await abrir(conTotal(26), '/?pagina=99');
      const router = TestBed.inject(Router);
      expect(router.url).toBe('/?pagina=3');
      expect(listar).toHaveBeenCalledTimes(2);
      expect(listar).toHaveBeenLastCalledWith(3, null);
      expect(texto()).toContain('Mostrando 21–26 de 26');
      expect(texto()).not.toContain('de 26 · 99');
    });

    it('conserva el filtro por tipo al corregir', async () => {
      await abrir(conTotal(26), '/?tipo=promociones&pagina=99');
      expect(TestBed.inject(Router).url).toBe('/?tipo=promociones&pagina=3');
      expect(listar).toHaveBeenLastCalledWith(3, 'PROMOCION');
    });

    it('lista vacía con pagina=5: sin página en la URL, sin bucle', async () => {
      await abrir(conTotal(0), '/?tipo=avisos&pagina=5');
      expect(TestBed.inject(Router).url).toBe('/?tipo=avisos');
      expect(listar).toHaveBeenCalledTimes(2);
      expect(el().querySelector('.vacio')).not.toBeNull();
    });

    it('con una página válida no navega', async () => {
      await abrir(conTotal(26), '/?pagina=3');
      expect(TestBed.inject(Router).url).toBe('/?pagina=3');
      expect(listar).toHaveBeenCalledTimes(1);
    });

    it('la corrección usa replaceUrl: Atrás no vuelve a la página inexistente', async () => {
      let navegar!: ReturnType<typeof vi.spyOn>;
      await abrir(conTotal(26), '/?pagina=99', (router) => {
        navegar = vi.spyOn(router, 'navigate');
      });
      expect(navegar).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ replaceUrl: true, queryParams: { pagina: 3 } }),
      );
    });
  });
});
