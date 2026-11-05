import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { SelectorImagenVuelo, tamanoLegible } from './selector-imagen-vuelo';

@Component({
  imports: [SelectorImagenVuelo],
  template: `<app-selector-imagen-vuelo [control]="control" idCampo="imagen" />`,
})
class Anfitrion {
  readonly control = new FormControl<File | null>(null);
}

function archivo(nombre: string, tipo: string, bytes: number): File {
  const f = new File(['x'], nombre, { type: tipo });
  Object.defineProperty(f, 'size', { value: bytes });
  return f;
}

describe('SelectorImagenVuelo', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let el: HTMLElement;

  function elegir(f: File): void {
    const entrada = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(entrada, 'files', { value: [f], configurable: true });
    entrada.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:vista');
    URL.revokeObjectURL = vi.fn();
    fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  const texto = () => el.textContent ?? '';

  it('vacío: invita a subir y dice que sin imagen se usa la ilustración por defecto', () => {
    expect(texto()).toContain('Sube una imagen del destino');
    expect(texto()).toContain('ilustración por defecto');
    expect(texto()).toContain('Elegir imagen');
  });

  it('con una imagen válida muestra vista previa, nombre, tamaño, «Cambiar imagen» y «Quitar»', () => {
    elegir(archivo('londres.jpg', 'image/jpeg', 1_258_291));
    expect(el.querySelector('img')?.getAttribute('src')).toBe('blob:vista');
    expect(texto()).toContain('londres.jpg');
    expect(texto()).toContain('1,2 MB');
    expect(texto()).toContain('Cambiar imagen');
    expect(texto()).toContain('Quitar');
    expect(fixture.componentInstance.control.value?.name).toBe('londres.jpg');
  });

  it('«Quitar» vuelve al estado vacío, libera la vista previa y anuncia el cambio', () => {
    elegir(archivo('londres.jpg', 'image/jpeg', 1000));
    const quitar = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Quitar'),
    )!;
    quitar.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista');
    expect(texto()).toContain('Sube una imagen del destino');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Imagen quitada');
  });

  it('un GIF se rechaza con el nombre del archivo y no queda en el control', () => {
    elegir(archivo('vuelo-final.gif', 'image/gif', 3_500_000));
    expect(fixture.componentInstance.control.value).toBeNull();
    const alerta = el.querySelector('[role="alert"]');
    expect(alerta?.textContent).toContain('«vuelo-final.gif» no se puede usar');
    expect(texto()).toContain('Elegir otra');
  });

  it('un archivo de más de 2 MB se rechaza', () => {
    elegir(archivo('grande.png', 'image/png', 2 * 1024 * 1024 + 1));
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(fixture.componentInstance.control.value).toBeNull();
  });

  it('muestra el error del servidor que llega por el control, sin color solo', () => {
    elegir(archivo('londres.png', 'image/png', 1000));
    fixture.componentInstance.control.setErrors({
      servidor: { mensaje: 'El archivo no es una imagen.' },
    });
    fixture.detectChanges();
    const alerta = el.querySelector('[role="alert"]');
    expect(alerta?.textContent).toContain('El archivo no es una imagen.');
    expect(alerta?.querySelector('mat-icon')).not.toBeNull();
  });

  it('elegir una imagen válida después de un rechazo quita el error', () => {
    elegir(archivo('a.gif', 'image/gif', 10));
    elegir(archivo('b.png', 'image/png', 10));
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.componentInstance.control.value?.name).toBe('b.png');
  });
});

describe('tamanoLegible', () => {
  it('un archivo apenas mayor que 2 MB no se redondea a «2 MB»', () => {
    expect(tamanoLegible(2 * 1024 * 1024 + 1024)).toBe('2,001 MB');
    expect(tamanoLegible(Math.round(1.2 * 1024 * 1024))).toBe('1,2 MB');
  });

  it('usa KB y MB', () => {
    expect(tamanoLegible(340 * 1024)).toBe('340 KB');
    expect(tamanoLegible(2 * 1024 * 1024)).toBe('2 MB');
  });
});

@Component({
  imports: [SelectorImagenVuelo],
  template: `<app-selector-imagen-vuelo
    [control]="control"
    idCampo="imagen"
    [imagenActual]="actual"
    (quitada)="quitadas.push($event)"
  />`,
})
class AnfitrionConActual {
  readonly control = new FormControl<File | null>(null);
  readonly quitadas: boolean[] = [];
  actual = { url: 'http://localhost/vuelos/a.jpg', nombre: 'pereira-bogota.jpg' };
}

describe('SelectorImagenVuelo con imagen actual (edición)', () => {
  let fixture: ComponentFixture<AnfitrionConActual>;
  let el: HTMLElement;
  const boton = (t: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(t));

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:vista');
    URL.revokeObjectURL = vi.fn();
    fixture = TestBed.createComponent(AnfitrionConActual);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  it('muestra la imagen guardada con «Cambiar imagen» y «Quitar»', () => {
    expect(el.querySelector('img')?.getAttribute('src')).toBe('http://localhost/vuelos/a.jpg');
    expect(el.textContent).toContain('pereira-bogota.jpg');
    expect(boton('Cambiar imagen')).toBeTruthy();
    expect(boton('Quitar')).toBeTruthy();
  });

  it('«Quitar» emite quitada, muestra el estado vacío y no toca el control', () => {
    boton('Quitar')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.quitadas).toEqual([true]);
    expect(el.textContent).toContain('Sube una imagen del destino');
    expect(fixture.componentInstance.control.value).toBeNull();
  });

  it('elegir un archivo nuevo muestra su vista previa y «Quitar» vuelve a la imagen actual', () => {
    const entrada = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    const f = archivo('nueva.png', 'image/png', 1000);
    Object.defineProperty(entrada, 'files', { value: [f], configurable: true });
    entrada.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelector('img')?.getAttribute('src')).toBe('blob:vista');
    boton('Quitar')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(el.querySelector('img')?.getAttribute('src')).toBe('http://localhost/vuelos/a.jpg');
    expect(fixture.componentInstance.quitadas).toEqual([]);
  });
});
