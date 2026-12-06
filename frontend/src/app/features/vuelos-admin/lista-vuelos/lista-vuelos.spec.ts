import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ResultadoFuerzaMayor } from '../../../core/modelos/fuerza-mayor';
import { PromocionesVuelo } from '../../../core/modelos/promocion';
import { Ciudad, FilaVuelo, FILTROS_VACIOS, PaginaVuelos } from '../../../core/modelos/vuelo';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { FuerzaMayorApiService } from '../../../core/vuelos/fuerza-mayor-api.service';
import {
  estadoListaDeUrl,
  ListaVuelos,
  MENSAJE_CODIGO,
  MENSAJE_FECHAS,
  parametrosDeLista,
  textoResultadoFuerzaMayor,
} from './lista-vuelos';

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

    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  },
  {
    id: 'c-per',
    nombre: 'Pereira',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: false,

    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  },
];

const variadas = [
  fila({ codigo: 1003, estado: 'REALIZADO', cupos: null }),
  fila({ codigo: 1011, tipo: 'NACIONAL', cupos: { PRIMERA: 0, ECONOMICA: 125 } }),
  fila({ codigo: 1005, promocion: 15 }),
  fila({ codigo: 1014, estado: 'CANCELADO', cupos: null }),
];

describe('ListaVuelos', () => {
  let fixture: ComponentFixture<ListaVuelos>;
  const listar = vi.fn();
  const cancelar = vi.fn();
  const ventas = vi.fn();
  const confirmarFm = vi.fn();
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

  async function crear(
    movil = false,
    inicial: PaginaVuelos = pagina(variadas),
    url = '/',
    respuesta?: (filtros: unknown, numero: number) => Promise<PaginaVuelos>,
    antes?: (router: Router) => void,
  ) {
    listar.mockReset();
    cancelar.mockReset();
    ventas.mockReset();
    confirmarFm.mockReset();
    if (respuesta) {
      listar.mockImplementation(respuesta);
    } else {
      listar.mockResolvedValue(inicial);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: VuelosApiService,
          useValue: { listar, cancelar, ventas, ciudades: () => Promise.resolve(ciudades) },
        },
        { provide: FuerzaMayorApiService, useValue: { confirmar: confirmarFm } },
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
    antes?.(TestBed.inject(Router));
    await TestBed.inject(Router).navigateByUrl(url);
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

  it('la tabla trae solo las columnas del contrato, sin dato de embarque', async () => {
    await crear();
    expect(qa('th').map((t) => t.textContent?.trim())).toEqual([
      'Código',
      'Ruta',
      'Salida (origen)',
      'Estado',
      'Costos',
      'Cupos libres',
      'Promoción',
      'Acciones',
    ]);
    expect(texto()).not.toContain('Por asignar');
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

  it('PROGRAMADO sin ventas: «Editar vuelo», «Crear promoción», «Ver promociones», «Ver detalle» y «Cancelar vuelo»', async () => {
    await crear();
    const opciones = await opcionesDelMenu(1011);
    expect(opciones.map((o) => o.textContent?.replace(/^[a-z_]+/, '').trim())).toEqual([
      'Editar vuelo',
      'Crear promoción',
      'Ver promociones',
      'Ver detalle',
      'Cancelar vuelo',
    ]);
    expect(opciones[0].getAttribute('href')).toBe('/admin/vuelos/1011/editar');
    expect(opciones[2].getAttribute('href')).toBe('/admin/vuelos/1011/promociones');
  });

  it('PROGRAMADO con ventas: «Crear promoción», «Ver promociones», «Ver detalle» y «Cancelar por fuerza mayor»', async () => {
    await crear(false, pagina([fila({ codigo: 1020, tieneVentas: true })]));
    const opciones = await opcionesDelMenu(1020);
    expect(opciones.map((o) => o.textContent?.replace(/^[a-z_]+/, '').trim())).toEqual([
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

  it('«Cancelar vuelo» abre el diálogo, envía la versión de la fila y muestra el resultado con la fila resaltada', async () => {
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

  it('«Volver a la lista» no cancela', async () => {
    await crear(false, pagina([fila({ codigo: 1011 })]));
    await opcionesDelMenu(1011);
    await clicEnOpcion('Cancelar vuelo');
    enDialogo('Volver a la lista')?.click();
    await asentar();
    expect(cancelar).not.toHaveBeenCalled();
    expect(q('.resultado')).toBeNull();
  });

  it('VUELO_MODIFICADO muestra «El vuelo cambió, recarga» y «Recargar lista» vuelve a cargar', async () => {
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

  const ventasFm = {
    tiquetesPagados: 175,
    reservasSinPagar: 6,
    reservasPagadas: 40,
    sinVentana: false,
  };
  const resultadoFm: ResultadoFuerzaMayor = {
    codigo: 1005,
    estado: 'CANCELADO',
    version: 3,
    motivo: 'Huelga o paro del personal',
    tituloNoticia: 'Vuelo 1005 cancelado por fuerza mayor',
    sinVentana: false,
    compradoresAvisados: 2,
    reservasPendientes: 2,
    reservasReembolsadas: 0,
    tiquetesReembolsados: 0,
    totalReembolsado: '0',
    reservasSinPagarCanceladas: 1,
    promocionesDesactivadas: 0,
  };

  async function elegirMotivoYCancelar(nombre: string) {
    document.querySelector<HTMLElement>('mat-dialog-container .mat-mdc-select-trigger')?.click();
    await vi.waitFor(() => expect(document.querySelectorAll('mat-option').length).toBe(8), {
      timeout: 4000,
    });
    Array.from(document.querySelectorAll<HTMLElement>('mat-option'))
      .find((o) => o.textContent?.includes(nombre))
      ?.click();
    await vi.waitFor(() => expect(enDialogo('Cancelar el vuelo')?.disabled).toBe(false), {
      timeout: 4000,
    });
    enDialogo('Cancelar el vuelo')?.click();
  }

  it('«Cancelar por fuerza mayor» abre un solo diálogo con los conteos y el motivo', async () => {
    await crear(false, pagina([fila({ codigo: 1005, tieneVentas: true })]));
    ventas.mockResolvedValue(ventasFm);
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    expect(ventas).toHaveBeenCalledWith(1005);
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    expect(textoDialogo()).toContain('Cancelar el vuelo 1005 por fuerza mayor');
    expect(textoDialogo()).toContain('Motivo');
    expect(enDialogo('Cancelar el vuelo')?.disabled).toBe(true);
  });

  it('al cancelar con un motivo, muestra el aviso de resultado, recarga y no navega', async () => {
    const f = fila({ codigo: 1005, tieneVentas: true, version: 2 });
    await crear(false, pagina([f]));
    ventas.mockResolvedValue(ventasFm);
    confirmarFm.mockResolvedValue(resultadoFm);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    listar.mockResolvedValue(pagina([{ ...f, estado: 'CANCELADO', version: 3 }]));
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    await elegirMotivoYCancelar('Huelga');
    await vi.waitFor(() =>
      expect(confirmarFm).toHaveBeenCalledWith(1005, { version: 2, motivo: 'HUELGA' }),
    );
    await new Promise((r) => setTimeout(r, 400));
    await asentar();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(q('.resultado app-aviso')?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Vuelo 1005 cancelado por fuerza mayor. Avisamos a 2 compradores para que elijan la solución y cancelamos 1 reserva sin pagar.',
    );
    expect(q('tr.fila--activa')).not.toBeNull();
    expect(listar).toHaveBeenCalledTimes(2);
    expect(navegar).not.toHaveBeenCalled();
  });

  it('«Volver» no cancela, no navega ni cambia la lista', async () => {
    await crear(false, pagina([fila({ codigo: 1005, tieneVentas: true })]));
    ventas.mockResolvedValue(ventasFm);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    enDialogo('Volver')?.click();
    await new Promise((r) => setTimeout(r, 500));
    expect(confirmarFm).not.toHaveBeenCalled();
    expect(navegar).not.toHaveBeenCalled();
    expect(q('.resultado')).toBeNull();
    expect(listar).toHaveBeenCalledTimes(1);
    expect(document.querySelector('mat-dialog-container')).toBeNull();
  });

  it('409 VUELO_MODIFICADO: «Recargar lista» recarga la lista sin aviso de éxito', async () => {
    await crear(false, pagina([fila({ codigo: 1005, tieneVentas: true })]));
    ventas.mockResolvedValue(ventasFm);
    confirmarFm.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { estadoHttp: 409, codigo: 'VUELO_MODIFICADO', mensaje: 'El vuelo cambió, recarga' },
      }),
    );
    await opcionesDelMenu(1005);
    await clicEnOpcion('Cancelar por fuerza mayor');
    await vi.waitFor(() => expect(textoDialogo()).toContain('175 tiquetes pagados'));
    await elegirMotivoYCancelar('Huelga');
    await vi.waitFor(() => expect(textoDialogo()).toContain('El vuelo cambió, recarga.'));
    enDialogo('Recargar lista')?.click();
    await new Promise((r) => setTimeout(r, 400));
    await asentar();
    expect(listar).toHaveBeenCalledTimes(2);
    expect(q('.resultado')).toBeNull();
  });

  describe('textoResultadoFuerzaMayor', () => {
    const base = { ...resultadoFm };
    it('con ventana: compradores avisados y reservas sin pagar', () => {
      expect(textoResultadoFuerzaMayor(base)).toBe(
        'Avisamos a 2 compradores para que elijan la solución y cancelamos 1 reserva sin pagar.',
      );
    });
    it('singular y sin reservas sin pagar', () => {
      expect(
        textoResultadoFuerzaMayor({
          ...base,
          compradoresAvisados: 1,
          reservasSinPagarCanceladas: 0,
        }),
      ).toBe('Avisamos a 1 comprador para que elijan la solución.');
    });
    it('solo reservas sin pagar', () => {
      expect(
        textoResultadoFuerzaMayor({
          ...base,
          compradoresAvisados: 0,
          reservasSinPagarCanceladas: 3,
        }),
      ).toBe('Cancelamos 3 reservas sin pagar.');
    });
    it('sin ventana: compras reembolsadas y reservas sin pagar', () => {
      expect(
        textoResultadoFuerzaMayor({
          ...base,
          sinVentana: true,
          reservasPendientes: 0,
          reservasReembolsadas: 2,
          reservasSinPagarCanceladas: 1,
        }),
      ).toBe('Reembolsamos 2 compras y cancelamos 1 reserva sin pagar.');
    });
  });

  it('CANCELADO: solo «Ver detalle»', async () => {
    await crear();
    const opciones = await opcionesDelMenu(1014);
    expect(opciones).toHaveLength(1);
    expect(opciones[0].textContent).toContain('Ver detalle');
  });

  it('la insignia «-X %» de la tabla es un enlace a las promociones del vuelo, con nombre accesible', async () => {
    await crear();
    const enlace = qa('tr.mat-mdc-row')[2].querySelector<HTMLAnchorElement>('a.promo-enlace');
    expect(enlace?.getAttribute('href')).toBe('/admin/vuelos/1005/promociones');
    expect(enlace?.getAttribute('aria-label')).toBe('Ver promociones del vuelo 1005 (-15 %)');
    expect(enlace?.querySelector('.promo mat-icon')).not.toBeNull();
    expect(qa('tr.mat-mdc-row')[1].querySelector('a.promo-enlace')).toBeNull();
  });

  it('en las tarjetas móviles la insignia también es un enlace', async () => {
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

  it('en móvil muestra tarjetas con código, estado, ruta, salida con zona, costos, cupos', async () => {
    await crear(true);
    expect(q('table')).toBeNull();
    const tarjetas = qa('li.tarjeta');
    expect(tarjetas.length).toBe(4);
    expect(tarjetas[0].textContent).toContain('1003');
    expect(tarjetas[0].textContent).toContain('05/11/2026 · 06:50 UTC-5');
    expect(tarjetas[0].textContent).toContain('$1.290.000');
    expect(tarjetas[2].textContent).toContain('-15 %');
    expect(
      Array.from(tarjetas[1].querySelectorAll('dt')).map((d) => d.textContent?.trim()),
    ).toEqual(['Económica', 'Primera', 'Cupos libres']);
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
        codigo: null,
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

  describe('página que no existe', () => {
    /** Como el backend: pasada la última página, la lista llega vacía con el total real. */
    const conTotal = (total: number) => (_filtros: unknown, numero: number) =>
      Promise.resolve(
        numero > Math.max(1, Math.ceil(total / 10))
          ? pagina([], total, numero)
          : pagina(variadas, total, numero),
      );

    it('pagina=99 con 26 vuelos pasa a la 3, conserva los filtros y no pinta un contador imposible', async () => {
      await crear(false, pagina(variadas), '/?estado=PROGRAMADO&pagina=99', conTotal(26));
      expect(TestBed.inject(Router).url).toBe('/?estado=PROGRAMADO&pagina=3');
      expect(listar).toHaveBeenCalledTimes(2);
      expect(q('.rango')?.textContent ?? texto()).toContain('Mostrando 21–26 de 26');
      expect(texto()).not.toContain('de 26 vuelos · 99');
    });

    it('lista vacía con pagina=5: sin página en la URL y sin bucle', async () => {
      await crear(false, pagina(variadas), '/?tipo=NACIONAL&pagina=5', conTotal(0));
      expect(TestBed.inject(Router).url).toBe('/?tipo=NACIONAL');
      expect(listar).toHaveBeenCalledTimes(2);
    });

    it('con una página válida no navega', async () => {
      await crear(false, pagina(variadas), '/?pagina=3', conTotal(26));
      expect(TestBed.inject(Router).url).toBe('/?pagina=3');
      expect(listar).toHaveBeenCalledTimes(1);
    });

    it('la corrección usa replaceUrl: Atrás no vuelve a la página inexistente', async () => {
      let navegar!: ReturnType<typeof vi.spyOn>;
      await crear(false, pagina(variadas), '/?pagina=99', conTotal(26), (router) => {
        navegar = vi.spyOn(router, 'navigate');
      });
      expect(navegar).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ replaceUrl: true, queryParams: { pagina: '3' } }),
      );
    });
  });

  describe('filtros y página en la URL', () => {
    const URL_COMPLETA =
      '/?estado=PROGRAMADO&tipo=NACIONAL&origen=c-bog&destino=c-per&desde=2026-12-01&hasta=2026-12-31&pagina=3';
    const formulario = () =>
      (
        fixture.componentInstance as unknown as {
          formulario: { getRawValue(): Record<string, unknown> };
        }
      ).formulario.getRawValue();

    it('abrir con filtros y página en la URL los aplica: consulta, chips y formulario', async () => {
      await crear(false, pagina(variadas, 26, 3), URL_COMPLETA);
      expect(listar).toHaveBeenCalledTimes(1);
      expect(listar).toHaveBeenCalledWith(
        {
          estado: 'PROGRAMADO',
          tipo: 'NACIONAL',
          idOrigen: 'c-bog',
          idDestino: 'c-per',
          fechaDesde: '2026-12-01',
          fechaHasta: '2026-12-31',
          codigo: null,
        },
        3,
      );
      expect(qa('mat-chip-row').map((c) => c.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        expect.stringContaining('Estado: Programado'),
        expect.stringContaining('Tipo: Nacional'),
        expect.stringContaining('Origen: Bogotá'),
        expect.stringContaining('Destino: Pereira'),
        expect.stringContaining('Fechas: 01/12/2026 – 31/12/2026'),
      ]);
      const v = formulario();
      expect(v['estado']).toBe('PROGRAMADO');
      expect(v['idOrigen']).toBe('c-bog');
      expect(v['fechaDesde']).toEqual(new Date(2026, 11, 1));
      expect(v['fechaHasta']).toEqual(new Date(2026, 11, 31));
    });

    it('los valores no válidos se ignoran: lista sin ese filtro, página 1', async () => {
      await crear(
        false,
        pagina(variadas),
        '/?estado=XX&tipo=Y&origen=a%20b&desde=2026-13-45&hasta=hoy&pagina=abc',
      );
      expect(listar).toHaveBeenCalledWith(FILTROS_VACIOS, 1);
      expect(qa('mat-chip-row').length).toBe(0);
    });

    it('una fecha final anterior a la inicial se descarta', async () => {
      await crear(false, pagina(variadas), '/?desde=2026-12-15&hasta=2026-12-01');
      expect(listar).toHaveBeenCalledWith(
        { ...FILTROS_VACIOS, fechaDesde: '2026-12-15', fechaHasta: null },
        1,
      );
    });

    it('aplicar, quitar un chip, limpiar y paginar cambian la URL', async () => {
      await crear(false, pagina(variadas, 26));
      const router = TestBed.inject(Router);
      q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
      await asentar();
      (
        fixture.componentInstance as unknown as { formulario: { patchValue(v: object): void } }
      ).formulario.patchValue({ estado: 'CANCELADO', tipo: 'NACIONAL' });
      q<HTMLButtonElement>('button[type="submit"]')?.click();
      await asentar();
      expect(router.url).toBe('/?estado=CANCELADO&tipo=NACIONAL');
      qa<HTMLButtonElement>('.paginador__pagina')[1]?.click();
      await asentar();
      expect(router.url).toBe('/?estado=CANCELADO&tipo=NACIONAL&pagina=2');
      expect(listar).toHaveBeenLastCalledWith(
        { ...FILTROS_VACIOS, estado: 'CANCELADO', tipo: 'NACIONAL' },
        2,
      );
      q<HTMLButtonElement>('button[aria-label="Quitar filtro Tipo: Nacional"]')?.click();
      await asentar();
      expect(router.url).toBe('/?estado=CANCELADO');
      expect(formulario()['tipo']).toBe('');
      q<HTMLButtonElement>('button[aria-label="Quitar filtro Estado: Cancelado"]')?.click();
      await asentar();
      expect(router.url).toBe('/');
      expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 1);
    });

    it('«Aplicar» con los mismos filtros vuelve a consultar', async () => {
      await crear(false, pagina(variadas), '/?estado=CANCELADO');
      expect(listar).toHaveBeenCalledTimes(1);
      q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
      await asentar();
      q<HTMLButtonElement>('button[type="submit"]')?.click();
      await asentar();
      expect(listar).toHaveBeenCalledTimes(2);
      expect(listar).toHaveBeenLastCalledWith({ ...FILTROS_VACIOS, estado: 'CANCELADO' }, 1);
      expect(TestBed.inject(Router).url).toBe('/?estado=CANCELADO');
    });

    it('«Aplicar» sin filtros ni cambios también vuelve a consultar', async () => {
      await crear();
      q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
      await asentar();
      q<HTMLButtonElement>('button[type="submit"]')?.click();
      await asentar();
      expect(listar).toHaveBeenCalledTimes(2);
      expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 1);
    });

    it('los filtros de fecha siguen siendo escribibles y aceptan fechas pasadas', async () => {
      await crear();
      q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
      await asentar();
      const desde = q<HTMLInputElement>('#fecha-desde')!;
      const hasta = q<HTMLInputElement>('#fecha-hasta')!;
      for (const campo of [desde, hasta]) {
        expect(campo.readOnly).toBe(false);
        expect(campo.hasAttribute('min')).toBe(false);
        expect(campo.hasAttribute('max')).toBe(false);
      }
      desde.value = '01/01/2020';
      desde.dispatchEvent(new Event('input'));
      hasta.value = '31/01/2020';
      hasta.dispatchEvent(new Event('input'));
      await asentar();
      expect(formulario()['fechaDesde']).toEqual(new Date(2020, 0, 1));
      expect(formulario()['fechaHasta']).toEqual(new Date(2020, 0, 31));
      q<HTMLButtonElement>('button[type="submit"]')?.click();
      await asentar();
      expect(listar).toHaveBeenLastCalledWith(
        { ...FILTROS_VACIOS, fechaDesde: '2020-01-01', fechaHasta: '2020-01-31' },
        1,
      );
    });

    it('Atrás del navegador restablece filtros y formulario desde la URL', async () => {
      await crear(false, pagina(variadas), '/?estado=REALIZADO');
      const router = TestBed.inject(Router);
      listar.mockResolvedValue(pagina(variadas, 26, 2));
      await router.navigateByUrl('/?tipo=NACIONAL&pagina=2');
      await asentar();
      expect(listar).toHaveBeenLastCalledWith({ ...FILTROS_VACIOS, tipo: 'NACIONAL' }, 2);
      expect(formulario()['estado']).toBe('');
      expect(formulario()['tipo']).toBe('NACIONAL');
    });

    describe('código del vuelo', () => {
      const deUrl = (consulta: string) =>
        estadoListaDeUrl(new URLSearchParams(consulta)).filtros.codigo;

      it('la URL acepta un entero positivo y descarta lo demás', () => {
        expect(deUrl('codigo=1003')).toBe(1003);
        expect(deUrl('codigo=abc')).toBeNull();
        expect(deUrl('codigo=0')).toBeNull();
        expect(deUrl('codigo=1.5')).toBeNull();
        expect(deUrl('codigo=1234567890')).toBeNull();
        expect(deUrl('')).toBeNull();
      });

      it('parametrosDeLista incluye el código solo si hay uno', () => {
        expect(parametrosDeLista({ ...FILTROS_VACIOS, codigo: 7 }, 1)).toEqual({ codigo: '7' });
        expect(parametrosDeLista(FILTROS_VACIOS, 1)).toEqual({});
      });

      it('aplicar envía el código a la API y crea el chip; quitarlo lo borra', async () => {
        await crear(false, pagina(variadas, 26));
        const router = TestBed.inject(Router);
        q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
        await asentar();
        const campo = q<HTMLInputElement>('#filtro-codigo')!;
        expect(q('label[for="filtro-codigo"]')?.textContent).toContain('Código del vuelo');
        campo.value = '1003';
        campo.dispatchEvent(new Event('input'));
        q<HTMLButtonElement>('button[type="submit"]')?.click();
        await asentar();
        expect(router.url).toBe('/?codigo=1003');
        expect(listar).toHaveBeenLastCalledWith({ ...FILTROS_VACIOS, codigo: 1003 }, 1);
        expect(q('mat-chip-row')?.textContent).toContain('Código: 1003');
        expect(formulario()['codigo']).toBe('1003');
        q<HTMLButtonElement>('button[aria-label="Quitar filtro Código: 1003"]')?.click();
        await asentar();
        expect(router.url).toBe('/');
        expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 1);
        expect(formulario()['codigo']).toBe('');
      });

      it('un código inválido muestra el error y no navega', async () => {
        await crear();
        const router = TestBed.inject(Router);
        q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
        await asentar();
        for (const texto of ['abc', '0']) {
          const campo = q<HTMLInputElement>('#filtro-codigo')!;
          campo.value = texto;
          campo.dispatchEvent(new Event('input'));
          q<HTMLButtonElement>('button[type="submit"]')?.click();
          await asentar();
          expect(q('#error-codigo')?.textContent).toContain(MENSAJE_CODIGO);
          expect(q('#filtro-codigo')?.getAttribute('aria-describedby')).toBe('error-codigo');
          expect(router.url).toBe('/');
        }
        expect(listar).toHaveBeenCalledTimes(1);
      });

      it('«Limpiar filtros» borra el código', async () => {
        await crear(false, pagina(variadas), '/?codigo=55');
        q<HTMLButtonElement>('button[aria-controls="panel-filtros"]')?.click();
        await asentar();
        expect(q<HTMLInputElement>('#filtro-codigo')?.value).toBe('55');
        const limpiar = qa<HTMLButtonElement>('.panel__acciones button')[1];
        limpiar.click();
        await asentar();
        expect(TestBed.inject(Router).url).toBe('/');
        expect(listar).toHaveBeenLastCalledWith(FILTROS_VACIOS, 1);
      });
    });

    it('«Ver detalle» pasa en el estado la URL actual con filtros y página', async () => {
      await crear(false, pagina(variadas, 26, 3), URL_COMPLETA);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const opciones = await opcionesDelMenu(1003);
      opciones[0].click();
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(navegar.mock.calls[0][1]?.state).toEqual({
        volverA:
          '/admin/vuelos?estado=PROGRAMADO&tipo=NACIONAL&origen=c-bog&destino=c-per&desde=2026-12-01&hasta=2026-12-31&pagina=3',
      });
    });

    it('sin filtros el estado es /admin/vuelos', async () => {
      await crear();
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const opciones = await opcionesDelMenu(1003);
      opciones[0].click();
      expect(navegar.mock.calls[0][1]?.state).toEqual({ volverA: '/admin/vuelos' });
    });
  });
});
