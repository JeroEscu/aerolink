import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatDialog } from '@angular/material/dialog';
import { MatSelectHarness } from '@angular/material/select/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import {
  PantallaFuerzaMayor,
  ReservaFuerzaMayor,
  ResultadoFuerzaMayor,
  TiqueteFuerzaMayor,
} from '../../../core/modelos/fuerza-mayor';
import { FuerzaMayorApiService } from '../../../core/vuelos/fuerza-mayor-api.service';
import { FuerzaMayor } from './fuerza-mayor';

const hora = (fecha: string, h: string) => ({
  instante: 'x',
  fecha,
  hora: h,
  ciudad: 'Bogotá',
  zona: 'UTC-5',
});

function tiquete(
  id: string,
  clase: 'ECONOMICA' | 'PRIMERA',
  nombres: string,
  apellidos: string,
  idViajero: string,
  menor = false,
): TiqueteFuerzaMayor {
  return {
    idTiquete: id,
    clase,
    precioPagado: clase === 'ECONOMICA' ? '157250' : '410000',
    tarjetaUltimos4: id === 't2' ? null : '4417',
    viajero: { idViajero, nombres, apellidos, menor, edad: menor ? 9 : 34, claveDocumento: `d-${idViajero}` },
  };
}

function reserva(
  n: number,
  cliente: string,
  tiquetes: TiqueteFuerzaMayor[],
  incluyeMenor = false,
): ReservaFuerzaMayor {
  return {
    idReserva: `r${n}`,
    codigoReserva: `R00000${n}`,
    idCliente: cliente,
    comprador: `Comprador ${n}`,
    incluyeMenor,
    tiquetes,
  };
}

/** 8 reservas (2 páginas): una con menor, una con dos económicas y cinco con una. */
function pantalla(parcial: Partial<PantallaFuerzaMayor> = {}): PantallaFuerzaMayor {
  const reservas = [
    reserva(1, 'c1', [tiquete('t1', 'ECONOMICA', 'Laura', 'Gómez', 'v1')]),
    reserva(
      2,
      'c2',
      [
        tiquete('t2', 'PRIMERA', 'Andrés', 'Rojas', 'v2'),
        tiquete('t3', 'ECONOMICA', 'Valentina', 'Rojas', 'v3', true),
      ],
      true,
    ),
    reserva(3, 'c3', [
      tiquete('t4', 'ECONOMICA', 'Julián', 'Ortiz', 'v4'),
      tiquete('t5', 'ECONOMICA', 'Mariana', 'Ortiz', 'v5'),
    ]),
    ...[4, 5, 6, 7, 8].map((n) =>
      reserva(n, `c${n}`, [tiquete(`t${n + 2}`, 'ECONOMICA', `Pasajero${n}`, 'Prueba', `v${n + 2}`)]),
    ),
  ];
  return {
    vuelo: {
      codigo: 1005,
      origen: 'Bogotá',
      destino: 'Medellín',
      tipo: 'NACIONAL',
      salida: hora('31/10/2026', '14:20'),
      estado: 'PROGRAMADO',
      version: 3,
    },
    conteos: {
      tiquetesPagados: 10,
      economica: 9,
      primera: 1,
      reservasConPagados: 8,
      reservasSinPagar: 6,
    },
    reservas,
    candidatos: [
      {
        codigo: 1019,
        origen: 'Bogotá',
        destino: 'Medellín',
        tipo: 'NACIONAL',
        salida: hora('16/11/2026', '07:30'),
        accion: 'REPROGRAMAR',
        cupos: { ECONOMICA: 2, PRIMERA: 12 },
      },
      {
        codigo: 1020,
        origen: 'Bogotá',
        destino: 'Medellín',
        tipo: 'NACIONAL',
        salida: hora('17/11/2026', '18:45'),
        accion: 'REPROGRAMAR',
        cupos: { ECONOMICA: 150, PRIMERA: 0 },
      },
      {
        codigo: 1009,
        origen: 'Bogotá',
        destino: 'Miami',
        tipo: 'INTERNACIONAL',
        salida: hora('05/11/2026', '06:50'),
        accion: 'REUBICAR',
        cupos: { ECONOMICA: 38, PRIMERA: 38 },
      },
    ],
    ocupacion: [{ idCliente: 'c1', codigoVuelo: 1009, tiquetesPagados: 1 }],
    documentosActivos: [{ codigoVuelo: 1009, claves: ['d-v1'] }],
    ...parcial,
  };
}

const resultado: ResultadoFuerzaMayor = {
  codigo: 1005,
  estado: 'CANCELADO',
  version: 4,
  motivo: 'Cierre del aeropuerto por clima adverso',
  tituloNoticia: 'Vuelo 1005 cancelado por fuerza mayor',
  reprogramados: 9,
  reubicados: 0,
  reintegrados: 1,
  totalReintegrado: '410000',
  cuposUsados: [{ codigo: 1020, ECONOMICA: 9, PRIMERA: 0 }],
  reservasNuevas: 8,
  reservasSinPagarCanceladas: 6,
  promocionesDesactivadas: 1,
};

const error = (status: number, codigo: string, mensaje: string, errores?: object[]) =>
  new HttpErrorResponse({
    status,
    error: { estadoHttp: status, codigo, mensaje, errores, ruta: '', fecha: '' },
  });

// Los selectores de Material con su panel en jsdom son lentos: más margen que los 5 s por defecto.
vi.setConfig({ testTimeout: 20_000 });

describe('FuerzaMayor (HU12)', () => {
  let fixture: ComponentFixture<FuerzaMayor>;
  let cargador: HarnessLoader;
  const obtener = vi.fn();
  const confirmar = vi.fn();
  const abrirDialogo = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const qa = (s: string) => Array.from(el().querySelectorAll<HTMLElement>(s));
  const boton = (t: string) =>
    qa('button, a').find((b) => b.textContent?.replace(/\s+/g, ' ').includes(t)) as
      | HTMLButtonElement
      | undefined;
  const confirmarBtn = () => el().querySelector<HTMLButtonElement>('.confirmar')!;
  /** Valor de una fila del resumen del lote. */
  const fila = (etiqueta: string) =>
    qa('.resumen__filas > div')
      .find((d) => d.querySelector('dt')?.textContent?.trim() === etiqueta)
      ?.querySelector('dd')
      ?.textContent?.trim();
  const pagina = (n: number) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="Página ${n}"]`);

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function abrir(
    respuesta: PantallaFuerzaMayor | HttpErrorResponse,
    opciones: { movil?: boolean } = {},
  ) {
    obtener.mockReset();
    confirmar.mockReset();
    abrirDialogo.mockReset();
    abrirDialogo.mockReturnValue({ afterClosed: () => of(true) });
    if (respuesta instanceof HttpErrorResponse) {
      obtener.mockRejectedValue(respuesta);
    } else {
      obtener.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: FuerzaMayorApiService, useValue: { obtener, confirmar } },
        { provide: MatDialog, useValue: { open: abrirDialogo } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ codigo: '1005' })) },
        },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: opciones.movil ?? false, breakpoints: {} }) },
        },
      ],
    });
    fixture = TestBed.createComponent(FuerzaMayor);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await asentar();
  }

  const select = (etiqueta: string) =>
    cargador.getHarness(MatSelectHarness.with({ selector: `[aria-label="${etiqueta}"]` }));

  async function elegir(etiqueta: string, opcion: RegExp | string): Promise<void> {
    const s = await select(etiqueta);
    await s.clickOptions({ text: opcion });
    await asentar();
  }

  async function aplicarClase(clase: 'Económica' | 'Primera clase', tipo: string, vuelo?: RegExp) {
    await elegir(`Solución para todos los tiquetes de ${clase}`, new RegExp(`^${tipo}$`));
    if (vuelo) {
      await elegir(`Vuelo nuevo para todos los tiquetes de ${clase}`, vuelo);
    }
    const filaClase = qa('.clase').find((c) => c.textContent?.includes(clase))!;
    filaClase.querySelector<HTMLButtonElement>('button')!.click();
    await asentar();
  }

  function escribirMotivo(valor: string): void {
    const ta = el().querySelector<HTMLTextAreaElement>('textarea')!;
    ta.value = valor;
    ta.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('B1.1 (HU12-V1): encabezado, conteos, aviso, motivo vacío, clases, reservas de 5 en 5 y resumen en cero', async () => {
    await abrir(pantalla());
    expect(obtener).toHaveBeenCalledWith('1005');
    expect(qa('h1')).toHaveLength(1);
    expect(texto()).toContain('Cancelar vuelo por fuerza mayor');
    expect(texto()).toContain('Vuelo 1005 · Bogotá → Medellín');
    expect(texto()).toContain('PROGRAMADO');
    expect(texto()).toContain('Nacional · 31/10/2026 · 14:20 · Bogotá, UTC-5');
    expect(texto()).toContain('9 económica · 1 primera');
    expect(texto()).toContain('Cada una se resuelve abajo');
    expect(texto()).toContain('no se puede deshacer');
    expect(el().querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('');
    expect(texto()).toContain('0 / 300');
    expect(qa('.clase')).toHaveLength(2);
    expect(texto()).toContain('Mostrando 1–5 de 8 reservas');
    expect(qa('section.reserva')).toHaveLength(5);
    expect(texto()).toContain('Resueltos 0 de 10');
    expect(fila('Sin resolver')).toBe('10');
    expect(texto()).toContain('Aún no hay vuelos nuevos elegidos.');
    expect(confirmarBtn().disabled).toBe(true);
    expect(texto()).toContain('Faltan: 10 tiquetes sin solución, el motivo.');
    expect(qa('.revisa')).toHaveLength(0);
  });

  it('con una sola clase con tiquetes, solo muestra su fila de «Solución por clase»', async () => {
    const p = pantalla();
    p.conteos = { ...p.conteos, economica: 0, primera: 1 };
    await abrir(p);
    expect(qa('.clase')).toHaveLength(1);
    expect(qa('.clase')[0].textContent).toContain('Primera clase');
  });

  it('B1.2: el selector solo ofrece la acción elegida y deja sin cupo la opción vacía', async () => {
    await abrir(pantalla());
    await elegir('Solución para todos los tiquetes de Primera clase', /^Reprogramar$/);
    const s = await select('Vuelo nuevo para todos los tiquetes de Primera clase');
    await s.open();
    const opciones = await s.getOptions();
    expect(opciones).toHaveLength(2);
    const textos = await Promise.all(opciones.map((o) => o.getText()));
    expect(textos[0]).toContain('1019 · Bogotá → Medellín');
    expect(textos[0]).toContain('12 libres en primera');
    expect(textos[1]).toContain('Sin cupos en primera');
    expect(await opciones[1].isDisabled()).toBe(true);
    expect(await opciones[0].isDisabled()).toBe(false);
  });

  it('B1.4 (HU12-V2): «Aplicar a la clase» llega a todos los tiquetes de la clase, en todas las páginas', async () => {
    await abrir(pantalla());
    await aplicarClase('Económica', 'Reprogramar', /1020/);
    expect(texto()).toContain('Aplicado');
    expect(texto()).toContain('Resueltos 9 de 10');
    expect(fila('Reprogramados')).toBe('9');
    expect(fila('Sin resolver')).toBe('1');
    expect(texto()).toContain('9 económica de 150 libres');
    expect(texto()).toContain('Faltan: 1 tiquete sin solución, el motivo.');
    // Un tiquete de la segunda página también quedó con la solución.
    pagina(2)?.click();
    await asentar();
    const s = await select('Solución para Pasajero8 Prueba');
    expect(await s.getValueText()).toBe('Reprogramar');
  });

  it('B1.3 (RF-26, J4): la acción por clase deja sin solución al documento repetido y muestra la razón', async () => {
    await abrir(pantalla());
    await aplicarClase('Económica', 'Reubicar', /1009/);
    expect(texto()).toContain('1 tiquete no se pudo asignar a este vuelo y quedó sin solución.');
    expect(texto()).not.toContain('1 tiquete no se pudo asignar a este vuelo y quedaron');
    expect(texto()).toContain('Este documento ya tiene un tiquete en este vuelo.');
    expect(texto()).toContain('Revisa el punto marcado antes de confirmar');
    const s = await select('Solución para Laura Gómez');
    expect(await s.getValueText()).toContain('Elige una solución');
    expect(confirmarBtn().disabled).toBe(true);
  });

  it('concordancia: con varios tiquetes sin solución el aviso va en plural', async () => {
    await abrir(
      pantalla({
        ocupacion: [
          { idCliente: 'c1', codigoVuelo: 1009, tiquetesPagados: 1 },
          { idCliente: 'c4', codigoVuelo: 1009, tiquetesPagados: 1 },
        ],
        documentosActivos: [{ codigoVuelo: 1009, claves: ['d-v1', 'd-v6'] }],
      }),
    );
    await aplicarClase('Económica', 'Reubicar', /1009/);
    expect(texto()).toContain('2 tiquetes no se pudieron asignar a este vuelo y quedaron sin solución.');
    expect(texto()).toContain('La razón está en cada uno.');
  });

  it('B1.3 (RF-26, J4): el selector por tiquete no ofrece el vuelo donde ya viaja ese documento', async () => {
    await abrir(pantalla());
    await elegir('Solución para Laura Gómez', /^Reubicar$/);
    const s = await select('Vuelo nuevo para Laura Gómez');
    await s.open();
    expect(await s.getOptions()).toHaveLength(0);
    await s.close();
    await elegir('Solución para Pasajero4 Prueba', /^Reubicar$/);
    const otro = await select('Vuelo nuevo para Pasajero4 Prueba');
    await otro.open();
    expect(await otro.getOptions()).toHaveLength(1);
  });

  it('B1.5 (HU12-V3): la reserva con un menor tiene una sola solución; soluciones distintas la marcan', async () => {
    await abrir(pantalla());
    expect(texto()).toContain('Incluye un menor');
    expect(texto()).toContain('todos sus tiquetes llevan la misma solución y el mismo vuelo nuevo');
    // Solo la reserva con menor tiene selector de reserva; sus tiquetes no tienen selectores propios.
    expect(await cargador.getAllHarnesses(MatSelectHarness.with({ selector: '[aria-label="Solución para Andrés Rojas"]' }))).toHaveLength(0);
    await aplicarClase('Primera clase', 'Reintegrar');
    await aplicarClase('Económica', 'Reprogramar', /1020/);
    const reserva2 = await select('Solución de la reserva R000002');
    expect(await reserva2.getValueText()).toBe('Soluciones distintas');
    expect(texto()).toContain(
      'La reserva R000002 incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.',
    );
    expect(texto()).toContain('la reserva R000002');
    expect(confirmarBtn().disabled).toBe(true);
    // Se unifica con el selector de la reserva.
    await elegir('Solución de la reserva R000002', /^Reintegrar$/);
    expect(texto()).not.toContain('incluye un menor: todos sus tiquetes deben tener');
    expect(qa('.reserva--error')).toHaveLength(0);
  });

  it('B1.5b: la reserva con un menor y soluciones distintas no cuenta como resuelta, sale en «Por corregir» y no deja confirmar', async () => {
    await abrir(pantalla());
    escribirMotivo('Cierre del aeropuerto por clima adverso');
    await aplicarClase('Primera clase', 'Reintegrar');
    await aplicarClase('Económica', 'Reprogramar', /1020/);
    // 10 tiquetes; los 2 de la reserva R000002 quedan pendientes.
    expect(texto()).toContain('Resueltos 8 de 10');
    expect(fila('Reprogramados')).toBe('8');
    expect(fila('Reintegrados')).toBe('0');
    expect(fila('Total a reintegrar')).toBe('$ 0');
    // A5.3: «Sin resolver» = total − resueltos (incluye los 2 de la reserva en conflicto).
    expect(fila('Sin resolver')).toBe('2');
    expect(['Reprogramados', 'Reubicados', 'Reintegrados', 'Sin resolver'].reduce((n, f) => n + Number(fila(f)), 0)).toBe(10);
    expect(texto()).toContain('8 económica de 150 libres');
    const linea = qa('.resumen .revisa')[0];
    expect(linea.textContent?.replace(/\s+/g, ' ')).toContain('Por corregir: 1 reserva (R000002)');
    expect(texto()).not.toContain('Faltan:');
    expect(confirmarBtn().disabled).toBe(true);
    // El salto de la línea enfoca la reserva.
    linea.querySelector<HTMLButtonElement>('button.enlace')!.click();
    await asentar();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('punto-reserva-r2'));
    // Al unificar, el avance llega al 100 % y el botón se activa.
    await elegir('Solución de la reserva R000002', /^Reintegrar$/);
    expect(texto()).toContain('Resueltos 10 de 10');
    expect(fila('Sin resolver')).toBe('0'); // A5.4
    expect(texto()).not.toContain('Por corregir');
    expect(confirmarBtn().disabled).toBe(false);
  });

  it('B1.6 (HU12-V5): motivo corto, cupo insuficiente y un tiquete sin solución se marcan y no dejan confirmar', async () => {
    await abrir(pantalla());
    await aplicarClase('Primera clase', 'Reintegrar');
    // 9 económicas a un vuelo con 2 cupos libres.
    await aplicarClase('Económica', 'Reprogramar', /1019/);
    await elegir('Solución para Pasajero4 Prueba', /^Reintegrar$/);
    await elegir('Solución de la reserva R000002', /^Reintegrar$/);
    escribirMotivo('Clima');
    await asentar();
    expect(texto()).toContain('Revisa los 2 puntos marcados antes de confirmar');
    expect(texto()).toContain('el motivo');
    expect(texto()).toContain('el vuelo 1019 sin cupos suficientes');
    expect(texto()).toContain('El motivo debe tener entre 10 y 300 caracteres (ahora tiene 5).');
    expect(texto()).toContain('El vuelo 1019 tiene 2 cupos libres en económica y el lote le asigna 7.');
    expect(texto()).toContain('Quita al menos 5 tiquetes o elige otro vuelo.');
    expect(texto()).toContain('7 económica de 2 libres · faltan 5 cupos');
    expect(confirmarBtn().disabled).toBe(true);
    // Al corregir todo, el botón se activa.
    await aplicarClase('Económica', 'Reprogramar', /1020/);
    await elegir('Solución de la reserva R000002', /^Reintegrar$/);
    escribirMotivo('Cierre del aeropuerto por clima adverso');
    await asentar();
    expect(qa('.revisa')).toHaveLength(0);
    expect(texto()).not.toContain('Faltan:');
    expect(confirmarBtn().disabled).toBe(false);
  });

  it('el aviso «Revisa los puntos» enlaza al punto: cambia de página, enfoca la reserva y se anuncia con role status', async () => {
    await abrir(pantalla());
    await aplicarClase('Económica', 'Reubicar', /1009/);
    const aviso = el().querySelector('.revisa')!;
    expect(aviso.getAttribute('role')).toBe('status');
    // Deja un tiquete de la segunda página con razón: pasa a cliente c8 sin ocupación -> forzamos con la página 2.
    pagina(2)?.click();
    await asentar();
    expect(texto()).toContain('Mostrando 6–8 de 8 reservas');
    expect(el().querySelectorAll('.revisa a').length).toBe(0);
    const botones = el().querySelectorAll<HTMLButtonElement>('.revisa button.enlace');
    expect(botones.length).toBeGreaterThan(0);
    botones.forEach((b) => expect(b.type).toBe('button'));
    const enlace = botones[0];
    enlace.focus();
    expect(document.activeElement).toBe(enlace);
    enlace.click();
    await asentar();
    expect(texto()).toContain('Mostrando 1–5 de 8 reservas');
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('punto-tiquete-t1'));
  });

  it('B1.7 (HU12-V7): solo reservas sin pagar, sin lista y con motivo válido se puede confirmar', async () => {
    await abrir(
      pantalla({
        reservas: [],
        candidatos: [],
        ocupacion: [],
        documentosActivos: [],
        conteos: {
          tiquetesPagados: 0,
          economica: 0,
          primera: 0,
          reservasConPagados: 0,
          reservasSinPagar: 3,
        },
      }),
    );
    expect(texto()).toContain('No hay tiquetes pagados por resolver');
    expect(texto()).toContain('Indica el motivo. Este vuelo no tiene tiquetes pagados.');
    expect(qa('.clase')).toHaveLength(0);
    expect(texto()).toContain('Nada por resolver');
    expect(confirmarBtn().disabled).toBe(true);
    expect(texto()).toContain('Faltan: el motivo.');
    escribirMotivo('Cierre de la ruta por orden de la autoridad aeronáutica.');
    await asentar();
    expect(confirmarBtn().disabled).toBe(false);
    confirmar.mockResolvedValue({ ...resultado, reprogramados: 0, reintegrados: 0 });
    confirmarBtn().click();
    await asentar();
    await vi.waitFor(() => expect(confirmar).toHaveBeenCalled());
    expect(confirmar.mock.calls[0][1].resoluciones).toEqual([]);
  });

  describe('estados al abrir (sin mockup)', () => {
    it('404: estado vacío con «Volver a la lista» y sin formulario', async () => {
      await abrir(error(404, 'NO_ENCONTRADO', 'No encontramos ese vuelo.'));
      expect(texto()).toContain('No encontramos ese vuelo');
      expect(boton('Volver a la lista')).toBeDefined();
      expect(el().querySelector('textarea')).toBeNull();
    });

    it('409 (sin ventas o no editable): muestra el mensaje del servidor y no el formulario', async () => {
      await abrir(
        error(409, 'VUELO_SIN_VENTAS', 'Este vuelo no tiene ventas ni reservas vigentes. Usa «Cancelar vuelo».'),
      );
      expect(texto()).toContain('Usa «Cancelar vuelo».');
      expect(boton('Volver a la lista')).toBeDefined();
      expect(el().querySelector('textarea')).toBeNull();
    });

    it('error de red: aviso con «Reintentar» que vuelve a pedir los datos', async () => {
      await abrir(new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }));
      expect(texto()).toContain('No hay conexión con el servidor.');
      obtener.mockResolvedValue(pantalla());
      boton('Reintentar')?.click();
      await asentar();
      expect(el().querySelector('textarea')).not.toBeNull();
    });

    it('mientras carga, muestra la barra de progreso', async () => {
      obtener.mockReset();
      obtener.mockReturnValue(new Promise(() => undefined));
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: FuerzaMayorApiService, useValue: { obtener, confirmar } },
          { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ codigo: '1005' })) } },
        ],
      });
      fixture = TestBed.createComponent(FuerzaMayor);
      fixture.detectChanges();
      expect(el().querySelector('mat-progress-bar')).not.toBeNull();
    });
  });

  describe('confirmar (HU12-V6 y HU12-V8)', () => {
    async function listoParaConfirmar() {
      await abrir(pantalla());
      await aplicarClase('Primera clase', 'Reintegrar');
      await aplicarClase('Económica', 'Reprogramar', /1020/);
      await elegir('Solución de la reserva R000002', /^Reintegrar$/);
      escribirMotivo('   Cierre del aeropuerto por clima adverso   ');
      await asentar();
    }

    it('abre el diálogo con el resumen y envía versión, motivo recortado y resoluciones en orden', async () => {
      await listoParaConfirmar();
      confirmar.mockResolvedValue(resultado);
      expect(confirmarBtn().disabled).toBe(false);
      confirmarBtn().click();
      await asentar();
      const datos = abrirDialogo.mock.calls[0][1].data;
      expect(datos.vuelo.codigo).toBe(1005);
      expect(datos.tiquetes).toBe(10);
      expect(datos.reservasSinPagar).toBe(6);
      expect(datos.motivo).toBe('Cierre del aeropuerto por clima adverso');
      expect(datos.resumen).toMatchObject({ reprogramados: 8, reintegrados: 2, totalReintegrado: '567250' });
      expect(abrirDialogo.mock.calls[0][1].disableClose).toBe(true);
      await vi.waitFor(() => expect(confirmar).toHaveBeenCalled());
      const [codigo, cuerpo] = confirmar.mock.calls[0];
      expect(codigo).toBe('1005');
      expect(cuerpo.version).toBe(3);
      expect(cuerpo.motivo).toBe('Cierre del aeropuerto por clima adverso');
      expect(cuerpo.resoluciones.map((r: { idTiquete: string }) => r.idTiquete)).toEqual([
        't1',
        't2',
        't3',
        't4',
        't5',
        't6',
        't7',
        't8',
        't9',
        't10',
      ]);
      expect(cuerpo.resoluciones[0]).toEqual({
        idTiquete: 't1',
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: 1020,
      });
      expect(cuerpo.resoluciones[1]).toEqual({ idTiquete: 't2', tipo: 'REINTEGRAR' });
    });

    it('HU12-V8: muestra el resultado con «Los correos se están enviando…» y vuelve a la lista', async () => {
      await listoParaConfirmar();
      confirmar.mockResolvedValue(resultado);
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('Vuelo cancelado por fuerza mayor'));
      await asentar();
      expect(texto()).toContain('Todas las soluciones quedaron aplicadas.');
      expect(texto()).toContain('1005 · Bogotá → Medellín · 31/10/2026 · 14:20 UTC-5');
      expect(texto()).toContain('CANCELADO');
      expect(texto()).toContain('Cierre del aeropuerto por clima adverso');
      expect(texto()).toContain('10 resueltos: 9 reprogramados, 0 reubicados, 1 reintegrados');
      expect(texto()).toContain('$ 410.000 a la tarjeta con que se pagó');
      expect(texto()).toContain('Vuelo 1020: 9 económica');
      expect(texto()).toContain('6 canceladas, con aviso a quien las hizo');
      expect(texto()).toContain('Los correos se están enviando');
      expect(texto()).not.toContain('Correo enviado');
      expect(texto()).toContain('Publicada «Vuelo 1005 cancelado por fuerza mayor»');
      expect(qa('h1')).toHaveLength(1);
      expect(el().querySelector('a[href="/admin/vuelos"]')?.textContent).toContain('Volver a la lista');
      expect(document.activeElement?.tagName).toBe('H1');
    });

    it('si se cierra el diálogo sin aceptar, no se envía nada', async () => {
      await listoParaConfirmar();
      abrirDialogo.mockReturnValue({ afterClosed: () => of(false) });
      confirmarBtn().click();
      await asentar();
      expect(confirmar).not.toHaveBeenCalled();
      expect(el().querySelector('.confirmar')).not.toBeNull();
    });

    it('400 de forma: marca los puntos (campo resoluciones.N.*) y no pierde lo elegido', async () => {
      await listoParaConfirmar();
      confirmar.mockRejectedValue(
        error(400, 'VALIDACION', 'Hay datos no válidos.', [
          { campo: 'resoluciones.0.tipo', mensaje: 'Elige una solución: reprogramar, reubicar o reintegrar.' },
          { campo: 'motivo', mensaje: 'El motivo debe tener entre 10 y 300 caracteres.' },
        ]),
      );
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('Revisa los 2 puntos marcados'));
      expect(texto()).toContain('No se canceló el vuelo. Corrige los puntos marcados y confirma de nuevo.');
      expect(texto()).toContain('el tiquete de Laura Gómez');
      expect(texto()).toContain('Elige una solución: reprogramar, reubicar o reintegrar.');
      expect(confirmarBtn().disabled).toBe(true);
      expect(fila('Reprogramados')).toBe('8');
      // Cambiar algo deja atrás los errores del servidor.
      escribirMotivo('Cierre del aeropuerto por clima adverso!');
      await asentar();
      expect(qa('.revisa')).toHaveLength(0);
      expect(confirmarBtn().disabled).toBe(false);
    });

    it('409 CUPO_INSUFICIENTE: marca el vuelo y el tiquete con los mensajes del servidor', async () => {
      await listoParaConfirmar();
      confirmar.mockRejectedValue(
        error(409, 'CUPO_INSUFICIENTE', 'No hay cupos suficientes.', [
          { campo: 'vuelo:1020:ECONOMICA', mensaje: 'El vuelo 1020 tiene 3 cupos libres en económica y el lote le asigna 8.' },
          { campo: 'resoluciones[3]', mensaje: 'El comprador ya tendría más de 5 tiquetes en el vuelo 1020.' },
        ]),
      );
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('el vuelo 1020 sin cupos suficientes'));
      expect(texto()).toContain('El vuelo 1020 tiene 3 cupos libres en económica y el lote le asigna 8.');
      expect(texto()).toContain('el tiquete de Julián Ortiz');
    });

    it('409 VUELO_MODIFICADO: «El vuelo cambió, recarga.» con «Recargar», que pierde lo elegido', async () => {
      await listoParaConfirmar();
      confirmar.mockRejectedValue(error(409, 'VUELO_MODIFICADO', 'El vuelo cambió, recarga.'));
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('El vuelo cambió, recarga.'));
      expect(boton('Recargar')).toBeDefined();
      obtener.mockResolvedValue(pantalla());
      boton('Recargar')?.click();
      await asentar();
      expect(obtener).toHaveBeenCalledTimes(2);
      expect(texto()).toContain('Resueltos 0 de 10');
      expect(el().querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('');
      expect(texto()).not.toContain('El vuelo cambió, recarga.');
    });

    it('409 CONFLICTO: muestra el mensaje del servidor con «Recargar»', async () => {
      await listoParaConfirmar();
      confirmar.mockRejectedValue(
        error(409, 'CONFLICTO', 'No se pudo completar la operación por un conflicto con los datos.'),
      );
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('por un conflicto con los datos'));
      expect(boton('Recargar')).toBeDefined();
    });

    it('409 VUELO_NO_EDITABLE: avisa y ofrece «Volver a la lista»', async () => {
      await listoParaConfirmar();
      confirmar.mockRejectedValue(error(409, 'VUELO_NO_EDITABLE', 'Este vuelo ya no está programado.'));
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('Este vuelo ya no está programado.'));
      expect(boton('Volver a la lista')).toBeDefined();
    });

    it('error de red: aviso con «Reintentar» que reenvía lo mismo sin perder lo elegido', async () => {
      await listoParaConfirmar();
      confirmar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }));
      confirmar.mockResolvedValue(resultado);
      confirmarBtn().click();
      await asentar();
      await vi.waitFor(() => expect(texto()).toContain('No hay conexión con el servidor.'));
      expect(texto()).toContain('Lo que elegiste sigue aquí.');
      expect(fila('Reprogramados')).toBe('8');
      boton('Reintentar')?.click();
      await asentar();
      await vi.waitFor(() => expect(confirmar).toHaveBeenCalledTimes(2));
      expect(confirmar.mock.calls[1][1]).toEqual(confirmar.mock.calls[0][1]);
      await vi.waitFor(() => expect(texto()).toContain('Vuelo cancelado por fuerza mayor'));
    });
  });

  describe('botón siempre visible (B4.4)', () => {
    it('«Confirmar cancelación» y «Faltan» van en un pie fuera del cuerpo desplazable, después del resumen', async () => {
      await abrir(pantalla());
      const resumen = qa('aside.resumen')[0];
      const cuerpo = resumen.querySelector('.resumen__cuerpo')!;
      const pie = resumen.querySelector('.resumen__pie')!;
      const boton = pie.querySelector('button.confirmar');
      expect(boton?.textContent).toContain('Confirmar cancelación');
      expect(pie.querySelector('.resumen__faltan')?.textContent).toContain('Faltan');
      expect(cuerpo.contains(boton)).toBe(false);
      expect(cuerpo.querySelector('button.confirmar, .resumen__faltan')).toBeNull();
      expect(cuerpo.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(cuerpo.textContent).toContain('Cupos en vuelos nuevos');
    });

    it('el resumen va después del trabajo en el DOM, para que el foco llegue al botón al final', async () => {
      await abrir(pantalla());
      const principal = qa('.trabajo__principal')[0];
      const resumen = qa('aside.resumen')[0];
      expect(principal.compareDocumentPosition(resumen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(principal.querySelector('#punto-motivo-campo')).not.toBeNull();
      expect(principal.querySelector('h1')).not.toBeNull();
    });
  });

  describe('móvil (HU12-V*-M)', () => {
    it('cada reserva es una tarjeta que se despliega, con «Sin resolver» y el menor marcado', async () => {
      await abrir(pantalla(), { movil: true });
      expect(qa('.tiquete')).toHaveLength(0);
      expect(qa('.chip').filter((c) => c.textContent?.includes('Sin resolver'))).toHaveLength(5);
      expect(texto()).toContain('Comprador 1 · 1 tiquete');
      expect(texto()).toContain('Incluye un menor');
      const alternar = qa('.reserva__alternar')[0];
      expect(alternar.getAttribute('aria-expanded')).toBe('false');
      expect(alternar.getAttribute('aria-label')).toBe('Mostrar los tiquetes de la reserva R000001');
      alternar.click();
      await asentar();
      expect(qa('.tiquete')).toHaveLength(1);
      expect(alternar.getAttribute('aria-expanded')).toBe('true');
      expect(texto()).toContain('Laura Gómez');
    });

    it('A5.5: la barra fija trae el avance, el reintegro y la barra de progreso', async () => {
      await abrir(pantalla(), { movil: true });
      await aplicarClase('Primera clase', 'Reintegrar');
      const barra = qa('.resumen__pie .avance')[0];
      expect(barra.textContent?.replace(/\s+/g, ' ')).toContain('1 de 10 resueltos');
      expect(barra.textContent).toContain('Reintegro $');
      expect(barra.querySelector('mat-progress-bar[aria-label]')).not.toBeNull();
      expect(barra.querySelector('.avance__corregir')).toBeNull();
    });

    it('A5.6: con una reserva en conflicto la barra dice «Por corregir» y su enlace enfoca el encabezado', async () => {
      await abrir(pantalla(), { movil: true });
      await aplicarClase('Primera clase', 'Reintegrar');
      await aplicarClase('Económica', 'Reprogramar', /1020/);
      const corregir = qa('.resumen__pie .avance__corregir')[0];
      expect(corregir.textContent?.replace(/\s+/g, ' ')).toContain('Por corregir: 1 reserva');
      corregir.querySelector<HTMLButtonElement>('button.enlace')!.click();
      await asentar();
      await vi.waitFor(() => expect(document.activeElement?.id).toBe('punto-encabezado-r2'));
      expect(document.activeElement?.textContent).toContain('Reserva R000002');
    });

    it('un punto marcado despliega su reserva', async () => {
      await abrir(pantalla(), { movil: true });
      await aplicarClase('Económica', 'Reubicar', /1009/);
      qa('.revisa button.enlace')[0].click();
      await asentar();
      expect(qa('.tiquete').length).toBeGreaterThan(0);
      expect(texto()).toContain('Este documento ya tiene un tiquete en este vuelo.');
    });
  });
});
