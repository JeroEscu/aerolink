import { TestBed } from '@angular/core/testing';
import { PaginadorNumerado } from './paginador-numerado';

describe('PaginadorNumerado', () => {
  function crear(pagina: number, total: number) {
    const fixture = TestBed.createComponent(PaginadorNumerado);
    fixture.componentRef.setInput('pagina', pagina);
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const emitidas: number[] = [];
    fixture.componentInstance.cambio.subscribe((n) => emitidas.push(n));
    return { el, emitidas };
  }

  it('no se muestra con una sola página', () => {
    expect(crear(1, 10).el.querySelector('nav')).toBeNull();
  });

  it('muestra una página por cada diez vuelos y marca la actual con aria-current', () => {
    const { el } = crear(2, 26);
    const botones = Array.from(el.querySelectorAll('.paginador__pagina'));
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['1', '2', '3']);
    expect(el.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2');
  });

  it('emite la página elegida y no emite la actual', () => {
    const { el, emitidas } = crear(1, 26);
    const botones = Array.from(el.querySelectorAll<HTMLButtonElement>('.paginador__pagina'));
    botones[0].click();
    botones[2].click();
    expect(emitidas).toEqual([3]);
  });

  it('«Anterior» está inactivo en la primera y «Siguiente» en la última', () => {
    const primera = crear(1, 26).el.querySelectorAll<HTMLButtonElement>('button[mat-button]');
    expect(primera[0].disabled).toBe(true);
    expect(primera[1].disabled).toBe(false);
    const ultima = crear(3, 26).el.querySelectorAll<HTMLButtonElement>('button[mat-button]');
    expect(ultima[1].disabled).toBe(true);
  });

  it('con muchas páginas muestra una ventana de cinco', () => {
    const { el } = crear(10, 200);
    const textos = Array.from(el.querySelectorAll('.paginador__pagina')).map((b) =>
      b.textContent?.trim(),
    );
    expect(textos).toEqual(['8', '9', '10', '11', '12']);
  });
});
