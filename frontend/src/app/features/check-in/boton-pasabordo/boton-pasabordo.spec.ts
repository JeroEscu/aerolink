import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BotonPasabordo } from './boton-pasabordo';

@Component({
  imports: [BotonPasabordo],
  template:
    '<app-boton-pasabordo [descarga]="descarga" nombreArchivo="pasabordo-R000123-14C.pdf" nombreViajero="Camila Restrepo Gil" />',
})
class Anfitrion {
  descarga = vi.fn();
}

describe('BotonPasabordo', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<Anfitrion>>;
  const el = () => fixture.nativeElement as HTMLElement;
  const boton = () => el().querySelector<HTMLButtonElement>('button')!;

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  beforeEach(async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    fixture = TestBed.createComponent(Anfitrion);
    await asentar();
  });

  afterEach(() => vi.restoreAllMocks());

  it('tiene nombre accesible con el viajero', () => {
    expect(boton().getAttribute('aria-label')).toBe('Descargar pasabordo de Camila Restrepo Gil');
    expect(boton().textContent).toContain('Descargar pasabordo');
  });

  it('al pulsar pide el PDF y lo entrega con el nombre indicado', async () => {
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    fixture.componentInstance.descarga.mockResolvedValue(new Blob(['%PDF']));
    boton().click();
    await asentar();
    expect(fixture.componentInstance.descarga).toHaveBeenCalledTimes(1);
    expect((clic.mock.contexts[0] as HTMLAnchorElement).download).toBe('pasabordo-R000123-14C.pdf');
  });

  it('mientras baja se bloquea con «Descargando…»', async () => {
    let resolver!: (b: Blob) => void;
    fixture.componentInstance.descarga.mockReturnValue(new Promise((r) => (resolver = r)));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    boton().click();
    await asentar();
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toContain('Descargando…');
    expect(boton().getAttribute('aria-busy')).toBe('true');
    resolver(new Blob(['x']));
    await asentar();
    expect(boton().disabled).toBe(false);
  });

  it('si falla, muestra el mensaje junto al botón, asociado con aria-describedby', async () => {
    fixture.componentInstance.descarga.mockRejectedValue(new Error('x'));
    boton().click();
    await asentar();
    const error = el().querySelector('[role="alert"]')!;
    expect(error.textContent).toContain('Ocurrió un error inesperado. Inténtalo de nuevo.');
    expect(boton().getAttribute('aria-describedby')).toBe(error.id);
  });
});
