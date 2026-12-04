import { BreakpointObserver } from '@angular/cdk/layout';
import { CdkOverlayOrigin } from '@angular/cdk/overlay';
import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { FiltroDesplegable } from './filtro-desplegable';

@Component({
  imports: [FiltroDesplegable],
  template: `
    <app-filtro-desplegable
      etiqueta="Precio"
      [valor]="valor()"
      [validar]="validar"
      (aplicar)="eventos.push('aplicar')"
      (limpiar)="eventos.push('limpiar')"
      (descartar)="eventos.push('descartar')"
      (quitar)="eventos.push('quitar')"
    >
      <input id="campo" aria-label="Precio máximo" />
    </app-filtro-desplegable>
  `,
})
class Anfitrion {
  readonly valor = signal<string | null>(null);
  readonly eventos: string[] = [];
  mensajeError: string | null = null;
  readonly validar = () => this.mensajeError;
}

describe('FiltroDesplegable', () => {
  let fixture: ComponentFixture<Anfitrion>;

  const raiz = () => fixture.nativeElement as HTMLElement;
  const boton = () => raiz().querySelector<HTMLButtonElement>('.filtro__boton')!;
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container .filtro__panel');
  const panelBoton = (texto: string) =>
    Array.from(panel()!.querySelectorAll('button')).find((b) => b.textContent?.trim() === texto)!;

  async function estabilizar(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function abrir(): Promise<void> {
    boton().click();
    await estabilizar();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Anfitrion);
    await estabilizar();
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('muestra la etiqueta y abre el panel con los campos proyectados', async () => {
    expect(boton().textContent).toContain('Precio');
    expect(boton().getAttribute('aria-expanded')).toBe('false');
    expect(panel()).toBeNull();
    await abrir();
    expect(boton().getAttribute('aria-expanded')).toBe('true');
    expect(panel()?.getAttribute('role')).toBe('dialog');
    expect(panel()?.querySelector('#campo')).not.toBeNull();
  });

  it('el panel atrapa el foco (anclas de CDK; el foco real se comprueba en el navegador)', async () => {
    await abrir();
    expect(panel()!.parentElement!.querySelectorAll('.cdk-focus-trap-anchor').length).toBe(2);
  });

  it('«Aplicar» emite, cierra el panel y devuelve el foco a la caja', async () => {
    await abrir();
    panelBoton('Aplicar').click();
    await estabilizar();
    expect(fixture.componentInstance.eventos).toEqual(['aplicar']);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(boton());
  });

  it('con un error de validación muestra el mensaje, no aplica y deja el panel abierto', async () => {
    fixture.componentInstance.mensajeError = 'El precio debe ser mayor que cero.';
    await abrir();
    panelBoton('Aplicar').click();
    await estabilizar();
    expect(fixture.componentInstance.eventos).toEqual([]);
    expect(panel()).not.toBeNull();
    expect(panel()!.querySelector('[role="alert"]')?.textContent).toContain(
      'El precio debe ser mayor que cero.',
    );
    fixture.componentInstance.mensajeError = null;
    panelBoton('Aplicar').click();
    await estabilizar();
    expect(fixture.componentInstance.eventos).toEqual(['aplicar']);
    expect(panel()).toBeNull();
  });

  it('«Limpiar» emite y deja el panel abierto', async () => {
    await abrir();
    panelBoton('Limpiar').click();
    await estabilizar();
    expect(fixture.componentInstance.eventos).toEqual(['limpiar']);
    expect(panel()).not.toBeNull();
  });

  it('Escape cierra sin aplicar y devuelve el foco a la caja', async () => {
    await abrir();
    // CDK reconoce Escape por `keyCode`.
    panel()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    await estabilizar();
    expect(panel()).toBeNull();
    expect(fixture.componentInstance.eventos).toEqual(['descartar']);
    expect(document.activeElement).toBe(boton());
  });

  it('un clic fuera cierra sin aplicar', async () => {
    await abrir();
    document.body.click();
    await estabilizar();
    expect(panel()).toBeNull();
    expect(fixture.componentInstance.eventos).toEqual(['descartar']);
  });

  it('con valor aplicado muestra el valor y el «×» que lo quita', async () => {
    fixture.componentInstance.valor.set('Precio: hasta $500.000');
    await estabilizar();
    expect(boton().textContent).toContain('Precio: hasta $500.000');
    const quitar = raiz().querySelector<HTMLButtonElement>('.filtro__quitar')!;
    expect(quitar.getAttribute('aria-label')).toBe('Quitar el filtro de Precio');
    quitar.click();
    expect(fixture.componentInstance.eventos).toEqual(['quitar']);
  });

  it('sin valor no hay «×»', () => {
    expect(raiz().querySelector('.filtro__quitar')).toBeNull();
  });
});

@Component({
  imports: [FiltroDesplegable, CdkOverlayOrigin],
  template: `
    <button #filtrar cdkOverlayOrigin type="button" id="filtrar">Filtrar por</button>
    <app-filtro-desplegable
      etiqueta="Precio"
      [origenMovil]="origen() ?? null"
      (aplicar)="eventos.push('aplicar')"
      (descartar)="eventos.push('descartar')"
    >
      <input id="campo" aria-label="Precio máximo" />
    </app-filtro-desplegable>
  `,
})
class AnfitrionMovil {
  readonly origen = viewChild('filtrar', { read: CdkOverlayOrigin });
  readonly desplegable = viewChild.required(FiltroDesplegable);
  readonly eventos: string[] = [];
}

describe('FiltroDesplegable con el ancho de móvil', () => {
  let fixture: ComponentFixture<AnfitrionMovil>;
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container .filtro__panel');
  const filtrar = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('#filtrar')!;

  async function estabilizar(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  function montar(movil: boolean) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: movil, breakpoints: {} }) },
        },
      ],
    });
    fixture = TestBed.createComponent(AnfitrionMovil);
  }

  afterEach(() => fixture.destroy());

  it('abrir() abre el panel anclado al botón «Filtrar por»', async () => {
    montar(true);
    await estabilizar();
    fixture.componentInstance.desplegable().abrir();
    await estabilizar();
    expect(panel()).not.toBeNull();
    const caja = panel()!.getBoundingClientRect();
    const origen = filtrar().getBoundingClientRect();
    expect(Math.abs(caja.top - origen.bottom)).toBeLessThan(40);
  });

  it('al aplicar y al cerrar, el foco vuelve al botón «Filtrar por»', async () => {
    montar(true);
    await estabilizar();
    fixture.componentInstance.desplegable().abrir();
    await estabilizar();
    Array.from(panel()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Aplicar')!
      .click();
    await estabilizar();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(filtrar());

    fixture.componentInstance.desplegable().abrir();
    await estabilizar();
    panel()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    await estabilizar();
    expect(panel()).toBeNull();
    expect(fixture.componentInstance.eventos).toEqual(['aplicar', 'descartar']);
    expect(document.activeElement).toBe(filtrar());
  });

  it('en escritorio el foco vuelve a la píldora aunque haya un origen móvil', async () => {
    montar(false);
    await estabilizar();
    fixture.componentInstance.desplegable().abrir();
    await estabilizar();
    Array.from(panel()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Aplicar')!
      .click();
    await estabilizar();
    const pildora = (fixture.nativeElement as HTMLElement).querySelector('.filtro__boton');
    expect(document.activeElement).toBe(pildora);
  });
});
