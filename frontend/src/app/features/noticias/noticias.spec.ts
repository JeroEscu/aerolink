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
    titulo: 'Medellín → Bogotá',
    contenido: 'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $ 205.000',
    fechaPublicacion: '28/10/2026 09:40',
    codigoVuelo: 1028,
    imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    porcentaje: null,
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

  async function abrir(inicial: PaginaNoticias | Error, url = '/') {
    listar.mockReset();
    if (inicial instanceof Error) {
      listar.mockRejectedValue(inicial);
    } else {
      listar.mockResolvedValue(inicial);
    }
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NoticiasApiService, useValue: { listar } }],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(Noticias);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('lista cada noticia con imagen, insignia de tipo con icono, publicación, contenido y enlace al vuelo', async () => {
    await abrir(
      pagina([
        noticia({ id: 'a' }),
        noticia({
          id: 'b',
          tipo: 'PROMOCION',
          titulo: '-10 % Bogotá → Miami',
          contenido: 'Vuelo 1009',
          codigoVuelo: 1009,
          porcentaje: 10,
        }),
        noticia({
          id: 'c',
          tipo: 'CANCELACION',
          titulo: 'Barranquilla → Bogotá',
          contenido: 'Motivo: clima',
          codigoVuelo: 1014,
        }),
      ]),
    );
    const items = Array.from(el().querySelectorAll('li.noticia'));
    expect(items.length).toBe(3);
    const t = (i: number) => items[i].textContent?.replace(/\s+/g, ' ') ?? '';
    expect(t(0)).toContain('Nuevo vuelo');
    expect(t(0)).toContain('Publicada el 28/10/2026 · 09:40');
    expect(t(0)).toContain('Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5');
    expect(t(0)).toContain('Desde $ 205.000');
    expect(t(1)).toContain('Promoción');
    expect(t(2)).toContain('Vuelo cancelado');
    expect(items[0].querySelector('.tipo mat-icon')).not.toBeNull();
    expect(items[0].querySelector('img')?.getAttribute('src')).toContain('vuelo-por-defecto.svg');
    expect(items[1].querySelector('a')?.getAttribute('href')).toBe('/vuelos/1009');
  });

  it('en PROMOCION muestra la insignia «-X %» antes del título; en las demás no (AP-V3)', async () => {
    await abrir(
      pagina([
        noticia({ id: 'a' }),
        noticia({ id: 'b', tipo: 'PROMOCION', porcentaje: 25, titulo: 'Pereira → Bogotá' }),
      ]),
    );
    const items = Array.from(el().querySelectorAll('li.noticia'));
    expect(items[0].querySelector('.noticia__descuento')).toBeNull();
    const descuento = items[1].querySelector('.noticia__descuento .promo');
    expect(descuento?.textContent?.replace(/\s+/g, ' ')).toContain('Descuento de -25 %');
    expect(descuento?.querySelector('mat-icon')).not.toBeNull();
    const titulo = items[1].querySelector('.noticia__titulo')!;
    expect(
      descuento!.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('en las de nuevo vuelo, la última línea del contenido va en 700', async () => {
    await abrir(pagina([noticia({ id: 'a' })]));
    const lineas = Array.from(el().querySelectorAll('.noticia__linea'));
    expect(lineas.length).toBe(2);
    expect(lineas[0].classList).not.toContain('noticia__linea--final');
    expect(lineas[1].classList).toContain('noticia__linea--final');
  });

  it('muestra el rango y el paginador numerado; cambiar de página pide la siguiente', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27));
    expect(texto()).toContain('Mostrando 1–10 de 27 noticias');
    expect(
      Array.from(el().querySelectorAll('.paginador__pagina')).map((b) => b.textContent?.trim()),
    ).toEqual(['1', '2', '3']);
    listar.mockResolvedValue(pagina([noticia({ id: 'z' })], 27, 3));
    el().querySelectorAll<HTMLButtonElement>('.paginador__pagina')[2].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(listar).toHaveBeenLastCalledWith(3);
    expect(texto()).toContain('Mostrando 21–27 de 27 noticias');
  });

  it('sin noticias vigentes muestra un estado vacío', async () => {
    await abrir(pagina([]));
    expect(el().querySelector('.vacio')?.textContent).toContain('Aún no hay noticias');
  });

  it('un h1 único y, si falla, el error con «Reintentar»', async () => {
    await abrir(new Error('x'));
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    listar.mockResolvedValue(pagina([noticia({ id: 'a' })]));
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelectorAll('li.noticia').length).toBe(1);
  });

  it('U14: abrir con ?pagina=2 carga la página 2', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27, 2), '/?pagina=2');
    expect(listar).toHaveBeenCalledTimes(1);
    expect(listar).toHaveBeenCalledWith(2);
  });

  it('U14: un valor no válido de pagina se trata como la 1', async () => {
    for (const url of ['/?pagina=abc', '/?pagina=0', '/?pagina=-3', '/?pagina=2.5']) {
      TestBed.resetTestingModule();
      await abrir(pagina([noticia({ id: 'a' })], 27), url);
      expect(listar).toHaveBeenLastCalledWith(1);
    }
  });

  it('U14: paginar cambia la URL (la página 1 la deja sin parámetro) y carga esa página', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27));
    listar.mockResolvedValue(pagina([noticia({ id: 'z' })], 27, 3));
    el().querySelectorAll<HTMLButtonElement>('.paginador__pagina')[2].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/?pagina=3');
    expect(listar).toHaveBeenLastCalledWith(3);
    listar.mockResolvedValue(pagina([noticia({ id: 'a' })], 27, 1));
    el().querySelectorAll<HTMLButtonElement>('.paginador__pagina')[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/');
    expect(listar).toHaveBeenLastCalledWith(1);
  });

  it('U14: el enlace a la ficha lleva la URL de la página actual en el estado', async () => {
    await abrir(pagina([noticia({ id: 'a' })], 27, 2), '/?pagina=2');
    const enlace = fixture.debugElement.query(By.css('a.noticia__ver'));
    expect(enlace.injector.get(RouterLink).state).toEqual({ volverA: '/noticias?pagina=2' });
  });

  it('U14: en la página 1 el estado es /noticias sin parámetros', async () => {
    await abrir(pagina([noticia({ id: 'a' })]));
    const enlace = fixture.debugElement.query(By.css('a.noticia__ver'));
    expect(enlace.injector.get(RouterLink).state).toEqual({ volverA: '/noticias' });
  });
});
