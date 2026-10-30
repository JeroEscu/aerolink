import { TestBed } from '@angular/core/testing';
import { ImagenVuelo } from './imagen-vuelo';

describe('ImagenVuelo', () => {
  function crear(alt: string) {
    const fixture = TestBed.createComponent(ImagenVuelo);
    fixture.componentRef.setInput('url', 'http://x/vuelo.png');
    fixture.componentRef.setInput('alt', alt);
    fixture.detectChanges();
    return fixture;
  }

  it('muestra la imagen con su texto alternativo', () => {
    const img = (crear('Imagen de Londres').nativeElement as HTMLElement).querySelector('img');
    expect(img?.getAttribute('src')).toBe('http://x/vuelo.png');
    expect(img?.getAttribute('alt')).toBe('Imagen de Londres');
  });

  it('si la imagen no carga, muestra un marcador con icono y conserva el nombre accesible', () => {
    const fixture = crear('Imagen de Londres');
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Imagen de Londres');
  });
});
