import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  FiltrosAplicados,
} from '../../../core/modelos/busqueda';
import { FiltrosBusqueda } from './filtros-busqueda';

describe('FiltrosBusqueda', () => {
  let fixture: ComponentFixture<FiltrosBusqueda>;
  const aplicados: FiltrosAplicados[] = [];
  let limpiezas = 0;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const cajas = () => Array.from(el().querySelectorAll('app-filtro-desplegable'));
  const nombresDeCajas = () =>
    cajas().map((c) => c.querySelector('.filtro__boton .filtro__texto')?.textContent?.trim());
  const caja = (etiqueta: string) =>
    cajas().find((c) =>
      c.querySelector('.filtro__boton .filtro__texto')?.textContent?.trim().startsWith(etiqueta),
    )!;
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container .filtro__panel');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function crear(
    criterios: CriteriosBusqueda = CRITERIOS_VACIOS,
    conCodigo = true,
    conTipo = true,
  ) {
    fixture = TestBed.createComponent(FiltrosBusqueda);
    fixture.componentRef.setInput('criterios', criterios);
    fixture.componentRef.setInput('conCodigo', conCodigo);
    fixture.componentRef.setInput('conTipo', conTipo);
    fixture.componentInstance.aplicar.subscribe((f) => aplicados.push(f));
    fixture.componentInstance.limpiarTodo.subscribe(() => limpiezas++);
    await asentar();
  }

  async function aplicarEnCaja(etiqueta: string, campo: string, valor: string): Promise<void> {
    caja(etiqueta).querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    const entrada = panel()!.querySelector<HTMLInputElement>(campo)!;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    Array.from(panel()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Aplicar')!
      .click();
    await asentar();
  }

  beforeEach(() => {
    aplicados.length = 0;
    limpiezas = 0;
  });

  afterEach(() => fixture?.destroy());

  it('muestra las seis cajas y «Limpiar filtros»', async () => {
    await crear();
    expect(nombresDeCajas()).toEqual([
      'Hora',
      'Precio',
      'Clase',
      'Tipo de vuelo',
      'Duración',
      'Código del vuelo',
    ]);
    expect(el().querySelector('[aria-label="Filtrar por"]')).not.toBeNull();
    expect(texto(el().querySelector('.filtros__limpiar')!)).toBe(' Limpiar filtros ');
  });

  it('con conCodigo=false no hay caja de «Código del vuelo»', async () => {
    await crear(CRITERIOS_VACIOS, false);
    expect(nombresDeCajas()).toEqual(['Hora', 'Precio', 'Clase', 'Tipo de vuelo', 'Duración']);
    expect(el().querySelector('#filtro-codigo')).toBeNull();
  });

  it('con conTipo=false no hay caja de «Tipo de vuelo» (flujo 1 y paso de regreso)', async () => {
    await crear(CRITERIOS_VACIOS, false, false);
    expect(nombresDeCajas()).toEqual(['Hora', 'Precio', 'Clase', 'Duración']);
    expect(el().querySelector('[aria-label="Tipo de vuelo"]')).toBeNull();
  });

  it('con conTipo=false el tipo emitido es siempre null, aunque la URL traiga uno', async () => {
    await crear({ ...CRITERIOS_VACIOS, tipo: 'NACIONAL' }, false, false);
    await aplicarEnCaja('Precio', '#filtro-precio', '1000');
    expect(aplicados[0].tipo).toBeNull();
    expect(aplicados[0].precioMaximo).toBe(1000);
  });

  it('las etiquetas de precio y duración son las del cliente en todos los flujos', async () => {
    await crear();
    caja('Precio').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    expect(panel()?.querySelector('label[for="filtro-precio"]')?.textContent?.trim()).toBe(
      'Ingresa el precio máximo que deseas',
    );
    caja('Precio').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    caja('Duración').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    expect(panel()?.querySelector('label[for="filtro-duracion"]')?.textContent?.trim()).toBe(
      'Ingresa la duración máxima que deseas',
    );
  });

  it('muestra el valor aplicado de cada caja con «×»', async () => {
    await crear({
      ...CRITERIOS_VACIOS,
      horaDesde: '06:00',
      horaHasta: '12:00',
      precioMaximo: 500000,
      clase: 'PRIMERA',
      tipo: 'NACIONAL',
      duracionMaxima: 3,
      codigo: 1009,
    });
    expect(texto(caja('Hora'))).toContain('Hora: 06:00–12:00');
    expect(texto(caja('Precio'))).toContain('Precio: hasta $ 500.000');
    expect(texto(caja('Clase'))).toContain('Clase: Primera');
    expect(texto(caja('Tipo'))).toContain('Tipo: Nacional');
    expect(texto(caja('Duración'))).toContain('Duración: hasta 3 h');
    expect(texto(caja('Código'))).toContain('Código: 1009');
    expect(caja('Precio').querySelector('.filtro__quitar')).not.toBeNull();
  });

  it('aplicar emite todos los filtros juntos, con los valores de la URL en las demás cajas', async () => {
    await crear({ ...CRITERIOS_VACIOS, clase: 'PRIMERA', horaDesde: '06:00' });
    await aplicarEnCaja('Precio', '#filtro-precio', '500000');
    expect(aplicados).toEqual([
      {
        horaDesde: '06:00',
        horaHasta: '',
        precioMaximo: 500000,
        clase: 'PRIMERA',
        tipo: null,
        duracionMaxima: null,
        codigo: null,
      },
    ]);
  });

  it('«×» quita solo esa caja y emite los demás filtros', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMaximo: 500000, clase: 'PRIMERA' });
    caja('Precio').querySelector<HTMLButtonElement>('.filtro__quitar')!.click();
    await asentar();
    expect(aplicados).toEqual([
      {
        horaDesde: '',
        horaHasta: '',
        precioMaximo: null,
        clase: 'PRIMERA',
        tipo: null,
        duracionMaxima: null,
        codigo: null,
      },
    ]);
  });

  it('con conCodigo=false el código emitido es siempre null', async () => {
    await crear({ ...CRITERIOS_VACIOS, codigo: 1009 }, false);
    await aplicarEnCaja('Precio', '#filtro-precio', '1000');
    expect(aplicados[0].codigo).toBeNull();
    expect(aplicados[0].precioMaximo).toBe(1000);
  });

  it('un valor inválido no se emite y el panel muestra el error', async () => {
    await crear();
    await aplicarEnCaja('Duración', '#filtro-duracion', '25');
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('de 1 a 24');
    expect(aplicados).toEqual([]);
  });

  it('la hora final anterior a la inicial no se emite', async () => {
    await crear();
    caja('Hora').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    for (const [id, valor] of [
      ['#filtro-hora-desde', '12:00'],
      ['#filtro-hora-hasta', '11:00'],
    ]) {
      const entrada = panel()!.querySelector<HTMLInputElement>(id)!;
      entrada.value = valor;
      entrada.dispatchEvent(new Event('input'));
    }
    Array.from(panel()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Aplicar')!
      .click();
    await asentar();
    expect(panel()?.textContent).toContain('La hora final no puede ser anterior a la inicial.');
    expect(aplicados).toEqual([]);
  });

  it('cuando cambian los criterios, los valores aplicados se actualizan', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMaximo: 500000 });
    fixture.componentRef.setInput('criterios', CRITERIOS_VACIOS);
    await asentar();
    expect(caja('Precio').querySelector('.filtro__quitar')).toBeNull();
  });

  it('«Limpiar filtros» emite limpiarTodo sin tocar nada más', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMaximo: 500000 });
    el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
    expect(limpiezas).toBe(1);
    expect(aplicados).toEqual([]);
  });
});
