import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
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

  it('la etiqueta del campo de código invita a escribirlo y la píldora sigue siendo «Código del vuelo»', async () => {
    await crear();
    caja('Código del vuelo').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    expect(texto(panel()!.querySelector('label[for="filtro-codigo"]')!)).toBe(
      'Ingresa el código del vuelo',
    );
    expect(nombresDeCajas()).toContain('Código del vuelo');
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
    await aplicarEnCaja('Precio', '#filtro-precio-maximo', '1000');
    expect(aplicados[0].tipo).toBeNull();
    expect(aplicados[0].precioMaximo).toBe(1000);
  });

  it('las etiquetas de precio y duración son las del cliente en todos los flujos', async () => {
    await crear();
    caja('Precio').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    expect(panel()?.querySelector('label[for="filtro-precio-minimo"]')?.textContent?.trim()).toBe(
      'Ingresa el precio mínimo que deseas',
    );
    expect(panel()?.querySelector('label[for="filtro-precio-maximo"]')?.textContent?.trim()).toBe(
      'Ingresa el precio máximo que deseas',
    );
    expect(panel()?.querySelectorAll('.campo__ayuda').length).toBe(1);
    expect(panel()?.textContent).toContain('En pesos, sin puntos. Se compara con el precio final.');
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
    expect(texto(caja('Precio'))).toContain('Precio: hasta $500.000');
    expect(texto(caja('Clase'))).toContain('Clase: Primera');
    expect(texto(caja('Tipo'))).toContain('Tipo: Nacional');
    expect(texto(caja('Duración'))).toContain('Duración: hasta 3 h');
    expect(texto(caja('Código'))).toContain('Código: 1009');
    expect(caja('Precio').querySelector('.filtro__quitar')).not.toBeNull();
  });

  it('aplicar emite todos los filtros juntos, con los valores de la URL en las demás cajas', async () => {
    await crear({ ...CRITERIOS_VACIOS, clase: 'PRIMERA', horaDesde: '06:00' });
    await aplicarEnCaja('Precio', '#filtro-precio-maximo', '500000');
    expect(aplicados).toEqual([
      {
        horaDesde: '06:00',
        horaHasta: '',
        precioMinimo: null,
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
        precioMinimo: null,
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
    await aplicarEnCaja('Precio', '#filtro-precio-maximo', '1000');
    expect(aplicados[0].codigo).toBeNull();
    expect(aplicados[0].precioMaximo).toBe(1000);
  });

  it('un valor inválido no se emite y el panel muestra el error', async () => {
    await crear();
    await aplicarEnCaja('Duración', '#filtro-duracion', '25');
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('de 1 a 24');
    expect(aplicados).toEqual([]);
  });

  it('el resumen de la caja dice desde, hasta o el rango', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMinimo: 100000 });
    expect(texto(caja('Precio'))).toContain('Precio: desde $100.000');
    fixture.componentRef.setInput('criterios', { ...CRITERIOS_VACIOS, precioMaximo: 500000 });
    await asentar();
    expect(texto(caja('Precio'))).toContain('Precio: hasta $500.000');
    fixture.componentRef.setInput('criterios', {
      ...CRITERIOS_VACIOS,
      precioMinimo: 100000,
      precioMaximo: 500000,
    });
    await asentar();
    expect(texto(caja('Precio'))).toContain('Precio: $100.000 a $500.000');
  });

  it('aplica solo el mínimo', async () => {
    await crear();
    await aplicarEnCaja('Precio', '#filtro-precio-minimo', '100000');
    expect(aplicados[0].precioMinimo).toBe(100000);
    expect(aplicados[0].precioMaximo).toBeNull();
  });

  it('con el mínimo mayor que el máximo muestra el error y no aplica', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMaximo: 100000 });
    await aplicarEnCaja('Precio', '#filtro-precio-minimo', '200000');
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain(
      'El precio mínimo no puede ser mayor que el máximo.',
    );
    expect(aplicados).toEqual([]);
  });

  it('un mínimo fuera de rango no se aplica', async () => {
    await crear();
    await aplicarEnCaja('Precio', '#filtro-precio-minimo', '0');
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain(
      'precio mínimo como un número entero de 1 a 99.999.999',
    );
    expect(aplicados).toEqual([]);
  });

  it('«×» de la caja de precio quita los dos valores', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMinimo: 1000, precioMaximo: 5000 });
    caja('Precio').querySelector<HTMLButtonElement>('.filtro__quitar')!.click();
    await asentar();
    expect(aplicados[0].precioMinimo).toBeNull();
    expect(aplicados[0].precioMaximo).toBeNull();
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

describe('FiltrosBusqueda con el ancho de móvil', () => {
  let fixture: ComponentFixture<FiltrosBusqueda>;
  const aplicados: FiltrosAplicados[] = [];

  const el = () => fixture.nativeElement as HTMLElement;
  const boton = () => el().querySelector<HTMLButtonElement>('button.filtros__boton')!;
  const menu = () => document.querySelector<HTMLElement>('.mat-mdc-menu-panel');
  const opciones = () =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel .mat-mdc-menu-item'),
    );
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container .filtro__panel');

  async function asentar(): Promise<void> {
    // Sin `whenStable`: el cierre animado del menú no avisa a la zona.
    for (let i = 0; i < 6; i++) {
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  async function crear(
    criterios: CriteriosBusqueda = CRITERIOS_VACIOS,
    conTipo = true,
    conCodigo = true,
  ) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: true, breakpoints: {} }) },
        },
      ],
    });
    fixture = TestBed.createComponent(FiltrosBusqueda);
    fixture.componentRef.setInput('criterios', criterios);
    fixture.componentRef.setInput('conTipo', conTipo);
    fixture.componentRef.setInput('conCodigo', conCodigo);
    fixture.componentInstance.aplicar.subscribe((f) => aplicados.push(f));
    await asentar();
  }

  async function abrirMenu(): Promise<void> {
    boton().click();
    await asentar();
  }

  beforeEach(() => {
    aplicados.length = 0;
  });

  afterEach(() => fixture?.destroy());

  it('«Filtrar por» es un botón con icono y sin «Filtrar por:» ni píldoras visibles', async () => {
    await crear();
    expect(boton().textContent).toContain('Filtrar por');
    expect(boton().querySelector('mat-icon')?.textContent).toContain('filter_list');
    expect(el().querySelector('.filtros__titulo')).toBeNull();
    expect(el().querySelector('.filtros__cajas--ocultas')).not.toBeNull();
    expect(getComputedStyle(el().querySelector('app-filtro-desplegable')!).display).toBe('none');
    expect(el().querySelector('.filtros__limpiar')).not.toBeNull();
  });

  it('el menú trae seis opciones con código y tipo', async () => {
    await crear();
    await abrirMenu();
    expect(opciones().map((o) => o.textContent?.trim())).toEqual([
      'Hora',
      'Precio',
      'Clase',
      'Tipo de vuelo',
      'Duración',
      'Código del vuelo',
    ]);
  });

  it('el menú trae cuatro opciones en el modo viaje y en el regreso', async () => {
    await crear(CRITERIOS_VACIOS, false, false);
    await abrirMenu();
    expect(opciones().map((o) => o.textContent?.trim())).toEqual([
      'Hora',
      'Precio',
      'Clase',
      'Duración',
    ]);
  });

  it('una opción activa muestra su valor, la marca y lo dice con texto', async () => {
    await crear({ ...CRITERIOS_VACIOS, precioMaximo: 500000 });
    await abrirMenu();
    const precio = opciones()[1];
    expect(precio.textContent).toContain('Precio: hasta $500.000');
    expect(precio.querySelector('mat-icon')?.textContent).toContain('check');
    expect(precio.querySelector('.solo-lectores')?.textContent).toContain('activo');
    expect(opciones()[0].querySelector('mat-icon')).toBeNull();
  });

  it('el nombre accesible cuenta los filtros activos', async () => {
    await crear();
    expect(boton().getAttribute('aria-label')).toBe('Filtrar por');
    fixture.componentRef.setInput('criterios', { ...CRITERIOS_VACIOS, precioMaximo: 500000 });
    await asentar();
    expect(boton().getAttribute('aria-label')).toBe('Filtrar por, 1 filtro activo');
    fixture.componentRef.setInput('criterios', {
      ...CRITERIOS_VACIOS,
      precioMaximo: 500000,
      clase: 'PRIMERA',
    });
    await asentar();
    expect(boton().getAttribute('aria-label')).toBe('Filtrar por, 2 filtros activos');
  });

  it('elegir «Precio» abre su panel tras cerrar el menú y «Aplicar» emite', async () => {
    await crear();
    await abrirMenu();
    opciones()[1].click();
    await asentar();
    expect(menu()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(panel()!.querySelector('.filtro__titulo')?.textContent).toContain('Precio');
    const entrada = panel()!.querySelector<HTMLInputElement>('#filtro-precio-maximo')!;
    entrada.value = '300000';
    entrada.dispatchEvent(new Event('input'));
    Array.from(panel()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Aplicar')!
      .click();
    await asentar();
    expect(aplicados).toHaveLength(1);
    expect(aplicados[0].precioMaximo).toBe(300000);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(boton());
  });

  it('cerrar el menú sin elegir no abre ningún panel', async () => {
    await crear();
    await abrirMenu();
    menu()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    await asentar();
    expect(menu()).toBeNull();
    expect(panel()).toBeNull();
  });
});
