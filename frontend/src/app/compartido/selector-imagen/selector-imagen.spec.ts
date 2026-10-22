import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { SelectorImagen } from './selector-imagen';

@Component({
  imports: [SelectorImagen],
  template: '<app-selector-imagen [control]="control" idCampo="imagen" />',
})
class Anfitrion {
  control = new FormControl<File | null>(null);
}

describe('SelectorImagen', () => {
  async function pintar() {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const entrada = el.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    async function elegir(archivo: File) {
      Object.defineProperty(entrada, 'files', { value: [archivo], configurable: true });
      entrada.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    }
    return { fixture, el, elegir };
  }

  beforeEach(() => {
    URL.createObjectURL = () => 'blob:prueba';
    URL.revokeObjectURL = () => undefined;
  });

  it('sin imagen: círculo vacío (sin vista ni iniciales) y sin botón «Quitar»', async () => {
    const { el } = await pintar();
    const circulo = el.querySelector('.imagen__circulo');
    expect(circulo).toBeTruthy();
    expect(circulo?.textContent?.trim()).toBe('');
    expect(circulo?.querySelector('img')).toBeNull();
    expect(el.querySelector('button[aria-label="Quitar imagen de perfil"]')).toBeNull();
    expect(el.textContent).toContain('JPG, PNG, WebP, máx. 2 MB');
  });

  it('con imagen, la vista previa queda dentro del círculo', async () => {
    const { el, elegir } = await pintar();
    await elegir(new File(['x'], 'foto.png', { type: 'image/png' }));
    expect(el.querySelector('.imagen__circulo img')).toBeTruthy();
  });

  it('una imagen válida se guarda en el control y muestra la vista previa', async () => {
    const { fixture, el, elegir } = await pintar();
    const archivo = new File(['x'], 'foto.png', { type: 'image/png' });
    await elegir(archivo);
    expect(fixture.componentInstance.control.value).toBe(archivo);
    expect(el.querySelector('img')).toBeTruthy();
    expect(el.querySelector('button[aria-label="Quitar imagen de perfil"]')).toBeTruthy();
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('Vista previa de tu foto de perfil');
  });

  it('un archivo con formato no permitido muestra el error y no llega al control', async () => {
    const { fixture, el, elegir } = await pintar();
    await elegir(new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(el.querySelector('.campo__error')).toBeTruthy();
  });

  it('«Quitar imagen» vacía el control', async () => {
    const { fixture, el, elegir } = await pintar();
    await elegir(new File(['x'], 'foto.png', { type: 'image/png' }));
    el.querySelector<HTMLButtonElement>('button[aria-label="Quitar imagen de perfil"]')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(el.querySelector('img')).toBeNull();
  });
});
