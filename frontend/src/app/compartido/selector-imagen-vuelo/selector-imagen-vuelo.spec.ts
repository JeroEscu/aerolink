import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { SelectorImagenVuelo, tamanoLegible } from './selector-imagen-vuelo';

@Component({
  imports: [SelectorImagenVuelo],
  template: `<app-selector-imagen-vuelo
    [control]="control"
    idCampo="imagen"
    [urlPredeterminada]="predeterminada()"
    [notaPredeterminada]="nota()"
  />`,
})
class Anfitrion {
  readonly control = new FormControl<File | null>(null);
  readonly predeterminada = signal<string | null>(null);
  readonly nota = signal<string | null>(null);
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

  it('sin predeterminada: invita a subir y dice que sin imagen se usa la imagen predeterminada', () => {
    expect(texto()).toContain('Sube una imagen del destino');
    expect(texto()).toContain('imagen predeterminada');
    expect(texto()).toContain('Elegir imagen');
  });

  it('con predeterminada la muestra con la nota y solo «Cambiar imagen»', () => {
    fixture.componentInstance.predeterminada.set('http://localhost/predeterminadas/vuelo1.jpg');
    fixture.componentInstance.nota.set('Elige el destino para ver su imagen predeterminada');
    fixture.detectChanges();
    expect(el.querySelector('img')?.getAttribute('src')).toBe(
      'http://localhost/predeterminadas/vuelo1.jpg',
    );
    expect(texto()).toContain('Elige el destino para ver su imagen predeterminada');
    const botones = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(botones).toEqual(['Cambiar imagen']);
  });

  it('con una imagen válida muestra vista previa, nombre, tamaño, «Cambiar imagen» y «Usar la predeterminada»', () => {
    elegir(archivo('londres.jpg', 'image/jpeg', 1_258_291));
    expect(el.querySelector('img')?.getAttribute('src')).toBe('blob:vista');
    expect(texto()).toContain('londres.jpg');
    expect(texto()).toContain('1,2 MB');
    expect(texto()).toContain('Cambiar imagen');
    expect(texto()).toContain('Usar la predeterminada');
    expect(fixture.componentInstance.control.value?.name).toBe('londres.jpg');
  });

  it('«Usar la predeterminada» vuelve al estado sin archivo, libera la vista previa y anuncia el cambio', () => {
    elegir(archivo('londres.jpg', 'image/jpeg', 1000));
    const quitar = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Usar la predeterminada'),
    )!;
    quitar.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('imagen predeterminada');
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
    urlPredeterminada="http://localhost/predeterminadas/ciudades/bogota.png"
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

  it('muestra la imagen guardada con «Cambiar imagen» y «Usar la predeterminada»', () => {
    expect(el.querySelector('img')?.getAttribute('src')).toBe('http://localhost/vuelos/a.jpg');
    expect(el.textContent).toContain('pereira-bogota.jpg');
    expect(boton('Cambiar imagen')).toBeTruthy();
    expect(boton('Usar la predeterminada')).toBeTruthy();
  });

  it('«Usar la predeterminada» emite quitada, muestra la predeterminada y no toca el control', () => {
    boton('Usar la predeterminada')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.quitadas).toEqual([true]);
    expect(el.querySelector('img')?.getAttribute('src')).toBe(
      'http://localhost/predeterminadas/ciudades/bogota.png',
    );
    expect(boton('Usar la predeterminada')).toBeUndefined();
    expect(fixture.componentInstance.control.value).toBeNull();
  });

  it('elegir un archivo nuevo muestra su vista previa y «Usar la predeterminada» quita también la guardada', () => {
    const entrada = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    const f = archivo('nueva.png', 'image/png', 1000);
    Object.defineProperty(entrada, 'files', { value: [f], configurable: true });
    entrada.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelector('img')?.getAttribute('src')).toBe('blob:vista');
    boton('Usar la predeterminada')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(fixture.componentInstance.quitadas).toEqual([true]);
    expect(el.querySelector('img')?.getAttribute('src')).toBe(
      'http://localhost/predeterminadas/ciudades/bogota.png',
    );
  });
});
