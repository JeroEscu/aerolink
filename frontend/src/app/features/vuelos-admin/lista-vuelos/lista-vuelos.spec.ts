import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { PromocionesVuelo } from '../../../core/modelos/promocion';
import { Ciudad, FilaVuelo, FILTROS_VACIOS, PaginaVuelos } from '../../../core/modelos/vuelo';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { ListaVuelos, MENSAJE_FECHAS } from './lista-vuelos';

const hora = (fecha: string, h: string, zona = 'UTC-5') => ({
  instante: '2026-11-05T10:00:00.000Z',
  fecha,
  hora: h,
  ciudad: 'Bogotá',
  zona,
});

function fila(parcial: Partial<FilaVuelo> & Pick<FilaVuelo, 'codigo'>): FilaVuelo {
  return {
    origen: 'Bogotá',
    destino: 'Miami',
    tipo: 'INTERNACIONAL',
    salida: hora('05/11/2026', '06:50'),
    estado: 'PROGRAMADO',
    costoEconomica: 1290000,
    costoPrimera: 3100000,
    puerta: 'D3',
    cupos: { PRIMERA: 38, ECONOMICA: 140 },
    promocion: null,
    tieneVentas: false,
    version: 1,
    ...parcial,
  };
}

const pagina = (elementos: FilaVuelo[], total = elementos.length, numero = 1): PaginaVuelos => ({
  elementos,
  total,
  pagina: numero,
  tamano: 10,
});

const ciudades: Ciudad[] = [
  {
    id: 'c-bog',
    nombre: 'Bogotá',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
  },
  {
    id: 'c-per',
    nombre: 'Pereira',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: false,
  },
];

const variadas = [
  fila({ codigo: 1003, estado: 'REALIZADO', cupos: null, puerta: 'B4' }),
  fila({ codigo: 1011, tipo: 'NACIONAL', puerta: null, cupos: { PRIMERA: 0, ECONOMICA: 125 } }),
  fila({ codigo: 1005, promocion: 15 }),
  fila({ codigo: 1014, estado: 'CANCELADO', cupos: null, puerta: null }),
];

describe('ListaVuelos', () => {
  let fixture: ComponentFixture<ListaVuelos>;
  const listar = vi.fn();
  const cancelar = vi.fn();
  const ventas = vi.fn();
  const obtenerPromociones = vi.fn();
  const crearPromocion = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const qa = <T extends HTMLElement = HTMLElement>(s: string) =>
    Array.from(el().querySelectorAll<T>(s));
  const texto = () => el().textContent ?? '';

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function crear(movil = false, inicial: PaginaVuelos = pagina(variadas)) {
    listar.mockReset();
    cancelar.mockReset();
    ventas.mockReset();
    listar.mockResolvedValue(inicial);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: VuelosApiService,
          useValue: { listar, cancelar, ventas, ciudades: () => Promise.resolve(ciudades) },
        },
        {
          provide: PromocionesApiService,
          useValue: { obtener: obtenerPromociones, crear: crearPromocion },
        },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: movil, breakpoints: {} }) },
        },
      ],
    });
    fixture = TestBed.createComponent(ListaVuelos);
    await asentar();
  }

  it('pide la primera página sin filtros y muestra la tabla con sus columnas', async () => {
    await crear();
    expect(listar).toHaveBeenCalledWith(FILTROS_VACIOS, 1);
    const encabezados = qa('th').map((t) => t.textContent?.trim());
    expect(encabezados).toEqual(
      expect.arrayContaining([
        'Código',
        'Ruta',
        'Salida (origen)',
        'Estado',
        'Costos',
        'Puerta',
        'Cupos libres',
        'Promoción',
      ]),
    );
    expect(qa('tr.mat-mdc-row').length).toBe(4);
    expect(texto()).toContain('Mostrando 1–4 de 4 vuelos');
    expect(texto()).toContain('Orden: salida ascendente');
  });

  it('el estado se dice con texto e icono, no solo con color', async () => {
    await crear();
    const textos = qa('app-insignia-vuelo').map((i) => i.textContent);
    expect(textos.some((t) => t?.includes('REALIZADO'))).toBe(true);
    expect(textos.some((t) => t?.includes('PROGRAMADO'))).toBe(true);
    expect(textos.some((t) => t?.includes('CANCELADO'))).toBe(true);
    expect(qa('app-insignia-vuelo mat-icon').length).toBe(4);
  });

  it('puerta: «Por asignar» si está PROGRAMADO sin puerta y «—» en los demás sin puerta', async () => {
    await crear();
    const filas = qa('tr.mat-mdc-row');
    const celdaPuerta = (f: HTMLElement) =>
      f.querySelector('td.mat-column-puerta')?.textContent?.trim();
    expect(celdaPuerta(filas[1])).toBe('Por asignar');
    expect(celdaPuerta(filas[3])).toBe('—');
    expect(celdaPuerta(filas[0])).toBe('B4');
  });

  it('cupos: «—» si no está PROGRAMADO y el 0 se marca; promoción con icono y porcentaje', async () => {
    await crear();
    const filas = qa('tr.mat-mdc-row');
    const cupos = (f: HTMLElement) => f.querySelector('td.mat-column-cupos');
    expect(cupos(filas[0])?.textContent?.trim()).toBe('—');
    expect(cupos(filas[1])?.querySelector('.sin-cupos')?.textContent).toBe('0');
    const promo = filas[2].querySelector('td.mat-column-promocion .promo');
    expect(promo?.textContent).toContain('-15 %');
    expect(promo?.querySelector('mat-icon')).not.toBeNull();
    expect(filas[0].querySelector('td.mat-column-promocion')?.textContent?.trim()).toBe('—');
  });

  async function opcionesDelMenu(codigo: number): Promise<HTMLElement[]> {
    q<HTMLButtonElement>(`button[aria-label="Acciones del vuelo ${codigo}"]`)?.click();
    await asentar();
    return Array.from(
      document.querySelectorAll<HTMLElement>('.cdk-overlay-container [mat-menu-item]'),
    );
  }

  it('cada fila trae un menú con nombre accesible «Acciones del vuelo N»; un REALIZADO solo «Ver detalle»', async () => {
    await crear();
    expect(q('button[aria-label="Acciones del vuelo 1003"]')).not.toBeNull();
    expect(qa('button[aria-label^="Acciones del vuelo"]').length).toBe(4);
    const opciones = await opcionesDelMenu(1003);
    expect(opciones.map((o) => o.textContent?.trim())).toEqual(['visibilityVer detalle']);
    expect(opciones[0].getAttribute('href')).toBe('/vuelos/1003');
    expect(texto()).not.toContain('Crear promoción');
    expect(q('tr.fila--activa')).not.toBeNull();
  });

  it('C1: PROGRAMADO sin ventas: «Editar vuelo», «Asignar puerta» (con ?foco=puerta), «Crear promoción», «Ver promociones» y «Ver detalle»', async () => {
    await crear();
    const opciones = await opcionesDelMenu(1011);
    expect(opciones.map((o) => o.textContent?.replace(/^[a-z_]+/, '').trim())).toEqual([
      'Editar vuelo',
      'Asignar puerta',
      'Crear promoción',
      'Ver promociones',
      'Ver detalle',
      'Cancelar vuelo',
    ]);
    expect(opciones[0].getAttribute('href')).toBe('/admin/vuelos/1011/editar');
    expect(opciones[1].getAttribute('href')).toBe('/admin/vuelos/1011/editar?foco=puerta');
    expect(opciones[3].getAttribute('href')).toBe('/admin/vuelos/1011/promociones');
  });

  it('C1: PROGRAMADO con ventas: sin «Editar vuelo», con «Crear promoción» y «Ver promociones»', async () => {
    await crear(false, pagina([fila({ codigo: 1020, tieneVentas: true })]));
    const opciones = await opcionesDelMenu(1020);
    expect(opciones.map((o) => o.textContent?.replace(/^[a-z_]+/, '').trim())).toEqual([
      'Asignar puerta',
      'Crear promoción',
      'Ver promociones',
      'Ver detalle',
      'Cancelar por fuerza mayor',
    ]);
  });

  const clicEnOpcion = async (texto: string): Promise<void> => {
    Array.from(document.querySelectorAll<HTMLElement>('.cdk-overlay-container [mat-menu-item]'))
      .find((o) => o.textContent?.includes(texto))
      ?.click();
    await asentar();
  };
  const enDialogo = (t: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button')).find(
      (b) => b.textContent?.includes(t),
    );
  const textoDialogo = () => document.querySelector('mat-dialog-container')?.textContent ?? '';

  it('B2.1: «Cancelar vuelo» abre el diálogo, envía la versión de la fila y muestra el resultado con la fila resaltada', async () => {
    const fila1011 = fila({
      codigo: 1011,
      version: 7,
      tipo: 'NACIONAL',
      origen: 'Pereira',
      destino: 'Bogotá',
    });
    await crear(false, pagina([fila1011]));
    cancelar.mockResolvedValue({
      codigo: 1011,
      estado: 'CANCELADO',
      version: 8,
      promocionesDesactivadas: 1,
    });
    listar.mockResolvedValue(pagina([{ ...fila1011, estado: 'CANCELADO', version: 8 }]));
    await opcionesDelMenu(1011);
    await clicEnOpcion('Cancelar vuelo');
    expect(textoDialogo()).toContain('¿Cancelar el vuelo 1011?');
    expect(textoDialogo()).toContain('Pereira → Bogotá');
    enDialogo('Cancelar vuelo')?.click();
    await asentar();
    expect(cancelar).toHaveBeenCalledWith(1011, 7);
    await new Promise((r) => setTimeout(r, 400));
    await asentar();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(q('.resultado')?.textContent).toContain('Vuelo 1011 cancelado.');
    expect(q('.resultado')?.textContent).toContain('promociones quedaron desactivadas');
    expect(q('tr.fila--activa')).not.toBeNull();
    expect(listar).toHaveBeenCalledTimes(2);
    expect(q('.celda-codigo')?.closest('tr')?.textContent).toContain('CANCELADO');
  });

  it('B2.3: «Volver a la lista» no cancela', async () => {
    await crear(false, pagina([fila({ codigo: 1011 })]));
    await opcionesDelMenu(1011);
    await clicEnOpcion('Cancelar vuelo');
    enDialogo('Volver a la lista')?.click();
    await asentar();
    expect(cancelar).not.toHaveBeenCalled();
    expect(q('.resultado')).toBeNull();
  });

  it('B2.7: VUELO_MODIFICADO muestra «El vuelo cambió, recarga» y «Recargar lista» vuelve a cargar', async () => {
    await crear(false, pagina([fila({ codigo: 1011 })]));
    cancelar.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { estadoHttp: 409, codigo: 'VUELO_MODIFICADO', mensaje: 'El vuelo cambió, recarga' },
      }),
    );
    await opcionesDelMenu(1011);
    await clicEnOpcion('Cancelar vuelo');
    enDialogo('Cancelar vuelo')?.click();
    await asentar();
    expect(textoDialogo()).toContain('El vuelo cambió, recarga.');
    expect(enDialogo('Cancelar vuelo')).toBeUndefined();
    enDialogo('Recargar lista')?.click();
    await asentar();
    await new Promise((r) => setTimeout(r, 400));
    await asentar();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(listar).toHaveBeenCalledTimes(2);
    expect(q('.resultado')).toBeNull();
  });

  it('B4.1: «Cancelar por fuerza mayor» abre el diálogo con los conteos y sin aviso de iteración', async () => {
    await crear(false, pagina([fila({ codigo: 1005, tieneVentas: true })]));
    ventas.mockResolvedValue({ tiquetesPagados: 175, reservasSinPagar: 6 });
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    expect(ventas).toHaveBeenCalledWith(1005);
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    expect(textoDialogo()).not.toContain('siguiente iteración');
    expect(enDialogo('Cancelar por fuerza mayor')?.disabled).toBe(false);
  });

  it('B4.2: «Cancelar por fuerza mayor» del diálogo lleva a la pantalla de resoluciones', async () => {
    await crear(false, pagina([fila({ codigo: 1005, tieneVentas: true })]));
    ventas.mockResolvedValue({ tiquetesPagados: 175, reservasSinPagar: 6 });
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    enDialogo('Cancelar por fuerza mayor')?.click();
    await vi.waitFor(() =>
      expect(navegar).toHaveBeenCalledWith(['/admin/vuelos/1005/cancelar-fuerza-mayor']),
    );
  });

  it('B4.2: «Volver a la lista» no navega ni cambia nada', async () => {
    await crear(false, pagina([fila({ codigo: 1005, tieneVentas: true })]));
    ventas.mockResolvedValue({ tiquetesPagados: 175, reservasSinPagar: 6 });
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    enDialogo('Volver a la lista')?.click();
    await new Promise((r) => setTimeout(r, 500));
    expect(navegar).not.toHaveBeenCalled();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
  });

  it('CANCELADO: solo «Ver detalle»', async () => {
    await crear();
    const opciones = await opcionesDelMenu(1014);
    expect(opciones).toHaveLength(1);
    expect(opciones[0].textContent).toContain('Ver detalle');
  });

  it('C1: la insignia «-X %» de la tabla es un enlace a las promociones del vuelo, con nombre accesible', async () => {
    await crear();
    const enlace = qa('tr.mat-mdc-row')[2].querySelector<HTMLAnchorElement>('a.promo-enlace');
    expect(enlace?.getAttribute('href')).toBe('/admin/vuelos/1005/promociones');
    expect(enlace?.getAttribute('aria-label')).toBe('Ver promociones del vuelo 1005 (-15 %)');
    expect(enlace?.querySelector('.promo mat-icon')).not.toBeNull();
    expect(qa('tr.mat-mdc-row')[1].querySelector('a.promo-enlace')).toBeNull();
  });

  it('C1: en las tarjetas móviles la insignia también es un enlace', async () => {
    await crear(true);
    const enlace = qa('li.tarjeta')[2].querySelector<HTMLAnchorElement>('a.promo-enlace');
    expect(enlace?.getAttribute('href')).toBe('/admin/vuelos/1005/promociones');
    expect(enlace?.getAttribute('aria-label')).toBe('Ver promociones del vuelo 1005 (-15 %)');
  });

  it('criterio 1: «Crear promoción» abre el diálogo del vuelo y, al crear, navega con el resultado', async () => {
    const vuelo: PromocionesVuelo = {
      codigo: 1011,
      estado: 'PROGRAMADO',
      tipo: 'NACIONAL',
      origen: 'Bogotá',
      destino: 'Miami',
      salida: hora('05/11/2026', '06:50'),
      costoEconomica: 210000,
      costoPrimera: 480000,
      agotado: false,
      precio: { porcentaje: null, ECONOMICA: 210000, PRIMERA: 480000 },
      promociones: [],
    };
    const creada = { id: 'p', codigo: 1011, porcentaje: 25, aplica: true };
    await crear();
    obtenerPromociones.mockResolvedValue(vuelo);
    crearPromocion.mockResolvedValue(creada);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await opcionesDelMenu(1011);
    await clicEnOpcion('Crear promoción');
    await new Promise((r) => setTimeout(r, 0));
    await asentar();
    expect(obtenerPromociones).toHaveBeenCalledWith(1011);
    const campo = document.querySelector<HTMLInputElement>('mat-dialog-container input')!;
    expect(document.querySelector('mat-dialog-container h2')?.textContent).toContain('vuelo 1011');
    campo.value = '25';
    campo.dispatchEvent(new Event('input'));
    await asentar();
    enDialogo('Crear promoción')?.click();
    await new Promise((r) => setTimeout(r, 0));
    await asentar();
    expect(crearPromocion).toHaveBeenCalledWith(1011, 25);
    await vi.waitFor(() => expect(navegar).toHaveBeenCalled());
    expect(navegar).toHaveBeenCalledWith(['/admin/vuelos/1011/promociones'], {
      state: { creada },
    });
  });

  it('en móvil muestra tarjetas con código, estado, ruta, salida con zona, costos, cupos y puerta', async () => {
    await crear(true);
    expect(q('table')).toBeNull();
    const tarjetas = qa('li.tarjeta');
    expect(tarjetas.length).toBe(4);
    expect(tarjetas[0].textContent).toContain('1003');
    expect(tarjetas[0].textContent).toContain('05/11/2026 · 06:50 UTC-5');
    expect(tarjetas[0].textContent).toContain('$ 1.290.000');
    expect(tarjetas[2].textContent).toContain('-15 %');
    expect(tarjetas[1].textContent).toContain('Por asignar');
  });

  it('con total 0 y sin filtros invita a programar el primero', async () => {
    await crear(false, pagina([]));
    expect(texto()).toContain('Aún no hay vuelos');
    expect(q('.vacio a')?.textContent).toContain('Programar vuelo');
    expect(texto()).toContain('0 vuelos');
  });

  it('aplicar filtros pide la página 1 con los filtros y muestra un chip por filtro', async () => {
    await crear();
    q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
    await asentar();
    const grupo = (
      fixture.componentInstance as unknown as {
        formulario: { patchValue(v: object): void };
      }
    ).formulario;
    grupo.patchValue({
      estado: 'PROGRAMADO',
      idOrigen: 'c-per',
      fechaDesde: new Date(2026, 11, 1),
      fechaHasta: new Date(2026, 11, 15),
    });
    listar.mockResolvedValue(pagina([]));
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
    expect(listar).toHaveBeenLastCalledWith(
      {
        estado: 'PROGRAMADO',
        tipo: null,
        idOrigen: 'c-per',
        idDestino: null,
        fechaDesde: '2026-12-01',
        fechaHasta: '2026-12-15',
      },
      1,
    );
    const chips = qa('mat-chip-row').map((c) => c.textContent?.replace(/\s+/g, ' ').trim());
    expect(chips.length).toBe(3);
    expect(chips[0]).toContain('Estado: Programado');
    expect(chips[1]).toContain('Origen: Pereira');
    expect(chips[2]).toContain('Fechas: 01/12/2026 – 15/12/2026');
    expect(texto()).toContain('Filtros (3)');
    expect(texto()).toContain('No hay vuelos con estos filtros');
  });

  it('quitar un chip vuelve a pedir la lista sin ese filtro', async () => {
    await crear();
    q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
    await asentar();
    (
      fixture.componentInstance as unknown as { formulario: { patchValue(v: object): void } }
    ).formulario.patchValue({ tipo: 'NACIONAL' });
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
    q<HTMLButtonElement>('button[aria-label="Quitar filtro Tipo: Nacional"]')?.click();
    await asentar();
    expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 1);
    expect(qa('mat-chip-row').length).toBe(0);
  });

  it('«Limpiar filtros» del estado vacío restablece la lista', async () => {
    await crear();
    q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
    await asentar();
    (
      fixture.componentInstance as unknown as { formulario: { patchValue(v: object): void } }
    ).formulario.patchValue({ estado: 'CANCELADO' });
    listar.mockResolvedValue(pagina([]));
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
    listar.mockResolvedValue(pagina(variadas));
    const limpiar = qa<HTMLButtonElement>('.vacio button').find((b) =>
      b.textContent?.includes('Limpiar filtros'),
    );
    limpiar?.click();
    await asentar();
    expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 1);
    expect(qa('tr.mat-mdc-row').length).toBe(4);
  });

  it('un rango de fechas invertido se avisa y no consulta', async () => {
    await crear();
    q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
    await asentar();
    (
      fixture.componentInstance as unknown as { formulario: { patchValue(v: object): void } }
    ).formulario.patchValue({
      fechaDesde: new Date(2026, 11, 15),
      fechaHasta: new Date(2026, 11, 1),
    });
    const llamadas = listar.mock.calls.length;
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
    expect(q('#error-fechas')?.textContent).toContain(MENSAJE_FECHAS);
    expect(q('#error-fechas mat-icon')).not.toBeNull();
    expect(listar.mock.calls.length).toBe(llamadas);
  });

  it('el paginador numerado pide la página elegida', async () => {
    await crear(false, pagina(variadas, 26));
    expect(qa('.paginador__pagina').map((b) => b.textContent?.trim())).toEqual(['1', '2', '3']);
    listar.mockResolvedValue(pagina(variadas, 26, 2));
    qa<HTMLButtonElement>('.paginador__pagina')[1].click();
    await asentar();
    expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 2);
    expect(texto()).toContain('Mostrando 11–20 de 26 vuelos');
  });

  it('si falla la carga muestra el error y permite reintentar', async () => {
    await crear();
    listar.mockRejectedValueOnce(new Error('x'));
    (fixture.componentInstance as unknown as { cargar(): Promise<void> }).cargar();
    await asentar();
    expect(q('.carga-error [role="alert"]')).not.toBeNull();
    expect(q('.carga-error button')?.textContent).toContain('Reintentar');
  });
});
