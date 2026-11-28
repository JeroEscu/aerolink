import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import {
  CompraLista,
  HistorialItem,
  PaginaCompras,
  PaginaHistorial,
  PaginaReservas,
} from '../../core/modelos/reserva';
import { CheckInApiService } from '../../core/check-in/check-in-api.service';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import {
  compraLista,
  historialItem,
  reserva,
  reservaLista,
} from '../../core/reservas/reservas-prueba';
import { MisViajes, paginaDeUrl, pestanaDeUrl } from './mis-viajes';

function pagina(
  elementos: ReturnType<typeof reservaLista>[],
  total = elementos.length,
  numero = 1,
): PaginaReservas {
  return { elementos, total, pagina: numero, tamano: 10 };
}

function paginaCompras(
  elementos: CompraLista[],
  total = elementos.length,
  numero = 1,
): PaginaCompras {
  return { elementos, total, pagina: numero, tamano: 10 };
}

function paginaHistorial(
  elementos: HistorialItem[],
  total = elementos.length,
  numero = 1,
): PaginaHistorial {
  return { elementos, total, pagina: numero, tamano: 10 };
}

const doce = (desde: number, cuantas: number) =>
  Array.from({ length: cuantas }, (_, i) =>
    reservaLista({ id: `id-${desde + i}`, codigo: `R${String(desde + i).padStart(6, '0')}` }),
  );

describe('MisViajes (HU-15, R5; HU-16, R6)', () => {
  const listar = vi.fn();
  const listarCompras = vi.fn();
  const listarHistorial = vi.fn();
  const cancelar = vi.fn();
  const cancelarCompra = vi.fn();
  const detalle = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const tarjetas = () => Array.from(el().querySelectorAll('app-tarjeta-reserva'));
  const pestanas = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button'));
  const pestana = (t: string) => pestanas().find((b) => b.textContent?.includes(t))!;

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(
    respuesta: PaginaReservas | Error,
    url = '/mis-viajes',
    compras: PaginaCompras = paginaCompras([]),
    historial: PaginaHistorial = paginaHistorial([]),
  ): Promise<void> {
    listar.mockReset();
    listarCompras.mockReset();
    listarHistorial.mockReset();
    listarCompras.mockResolvedValue(compras);
    listarHistorial.mockResolvedValue(historial);
    if (respuesta instanceof HttpErrorResponse) {
      listar.mockRejectedValue(respuesta);
    } else {
      listar.mockResolvedValue(respuesta);
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, MisViajes);
    await asentar();
  }

  beforeEach(() => {
    listarHistorial.mockReset();
    listarHistorial.mockResolvedValue(paginaHistorial([]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'mis-viajes', component: MisViajes }]),
        {
          provide: ReservasApiService,
          useValue: { listar, listarCompras, listarHistorial, cancelar, cancelarCompra, detalle },
        },
        { provide: CheckInApiService, useValue: {} },
      ],
    });
  });

  it('paginaDeUrl: un entero de 1 en adelante; todo lo demás es la página 1', () => {
    expect(paginaDeUrl('3')).toBe(3);
    expect(paginaDeUrl(null)).toBe(1);
    expect(paginaDeUrl('0')).toBe(1);
    expect(paginaDeUrl('-2')).toBe(1);
    expect(paginaDeUrl('abc')).toBe(1);
    expect(paginaDeUrl('2.5')).toBe(1);
  });

  it('pestanaDeUrl: «compras» y «historial» abren las suyas; todo lo demás, Reservas', () => {
    expect(pestanaDeUrl('compras')).toBe('COMPRAS');
    expect(pestanaDeUrl('historial')).toBe('HISTORIAL');
    expect(pestanaDeUrl(null)).toBe('RESERVAS');
    expect(pestanaDeUrl('otra')).toBe('RESERVAS');
    expect(pestanaDeUrl('')).toBe('RESERVAS');
  });

  describe('pestañas (C7)', () => {
    beforeEach(() =>
      abrir(
        pagina([reservaLista(), reservaLista({ id: 'otra', codigo: 'R000124' })]),
        '/mis-viajes',
        paginaCompras([compraLista(), compraLista({ id: 'c2', codigo: 'R000201' })], 3),
        paginaHistorial([historialItem()], 27),
      ),
    );

    it('tres pestañas con sus tres contadores y Reservas activa', () => {
      const grupo = el().querySelector('mat-button-toggle-group')!;
      expect(grupo.getAttribute('aria-label')).toBe('Secciones de Mis viajes');
      expect(pestanas().map((b) => texto(b).trim())).toEqual([
        'Reservas (2)',
        'Compras (3)',
        'Historial (27)',
      ]);
      expect(pestana('Reservas').getAttribute('aria-checked')).toBe('true');
    });

    it('H2: las tres pestañas están habilitadas y no queda el aviso «llega pronto»', () => {
      for (const t of ['Reservas', 'Compras', 'Historial']) {
        const b = pestana(t);
        expect(b.getAttribute('aria-disabled')).not.toBe('true');
        expect(b.disabled).toBe(false);
      }
      expect(texto()).not.toContain('llega pronto');
    });

    it('al abrir pide las tres listas (para los tres contadores)', () => {
      expect(listar).toHaveBeenCalledWith(1);
      expect(listarCompras).toHaveBeenCalledWith(1);
      expect(listarHistorial).toHaveBeenCalledWith(1);
    });

    it('pulsar Historial pone ?pestana=historial y muestra sus filas', async () => {
      pestana('Historial').click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes?pestana=historial');
      expect(pestana('Historial').getAttribute('aria-checked')).toBe('true');
      expect(el().querySelectorAll('app-tarjeta-historial').length).toBe(1);
      expect(el().querySelector('app-tarjeta-reserva')).toBeNull();
    });

    it('C7.2: pulsar Compras pone ?pestana=compras y muestra las compras', async () => {
      pestana('Compras').click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes?pestana=compras');
      expect(pestana('Compras').getAttribute('aria-checked')).toBe('true');
      const filas = Array.from(el().querySelectorAll('app-tarjeta-compra'));
      expect(filas.map((f) => texto(f.querySelector('.codigo-reserva')!))).toEqual([
        'R000200',
        'R000201',
      ]);
      expect(texto(filas[0])).toContain('Vuelo 1055 · Medellín → Bogotá');
      expect(texto(filas[0])).toContain('26/11/2026 · 06:40');
      expect(texto(filas[0])).toContain('Económica · 2 pasajeros');
      expect(texto(filas[0])).toContain('Total pagado');
      expect(texto(filas[0])).toContain('$306.000');
      expect(el().querySelector('app-tarjeta-reserva')).toBeNull();
      const detalle = filas[0].querySelector('a[aria-label]')!;
      expect(detalle.getAttribute('aria-label')).toBe('Ver detalle de la compra R000200');
      expect(detalle.getAttribute('href')).toBe('/mis-viajes/c1');
    });

    it('volver a Reservas quita el parámetro', async () => {
      pestana('Compras').click();
      await asentar();
      pestana('Reservas').click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes');
    });
  });

  describe('Compras (C7.3)', () => {
    it('abre directamente con ?pestana=compras y pide su página', async () => {
      await abrir(
        pagina([reservaLista()]),
        '/mis-viajes?pestana=compras&pagina=2',
        paginaCompras([compraLista()], 12, 2),
      );
      expect(listarCompras).toHaveBeenCalledWith(2);
      expect(listar).toHaveBeenCalledWith(1);
      expect(pestana('Compras').getAttribute('aria-checked')).toBe('true');
      expect(texto(pestana('Compras'))).toContain('Compras (12)');
    });

    it('F6.1: la pendiente va con «Elige tu solución», plazo y «Elegir solución», sin «Cancelar compra»; el contador la incluye', async () => {
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=compras',
        paginaCompras([
          compraLista({
            id: 'p1',
            codigo: 'R000500',
            etiqueta: 'ELIGE_SOLUCION',
            cancelable: false,
            plazoSolucion: '2026-11-26T14:41:00.000Z',
          }),
          compraLista(),
        ]),
      );
      expect(texto(pestana('Compras'))).toContain('Compras (2)');
      const [primera, segunda] = Array.from(el().querySelectorAll('app-tarjeta-compra'));
      expect(texto(primera)).toContain('Elige tu solución');
      expect(texto(primera)).toContain('Elige antes del 26/11/2026, 09:41');
      expect(texto(primera)).not.toContain('Cancelar compra');
      expect(primera.querySelector('a[href="/mis-viajes/p1/solucion"]')?.textContent).toContain(
        'Elegir solución',
      );
      expect(texto(segunda)).toContain('Cancelar compra');
    });

    it('con 12 compras muestra 10 y el paginador de compras', async () => {
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=compras',
        paginaCompras(
          Array.from({ length: 10 }, (_, i) => compraLista({ id: `c${i}`, codigo: `R${300 + i}` })),
          12,
        ),
      );
      expect(el().querySelectorAll('app-tarjeta-compra').length).toBe(10);
      expect(el().querySelector('nav[aria-label="Páginas de compras"]')).not.toBeNull();
    });

    it('sin compras muestra el vacío de HU19-V4', async () => {
      await abrir(pagina([reservaLista()]), '/mis-viajes?pestana=compras');
      const vacio = el().querySelector('.vacio')!;
      expect(texto(vacio)).toContain('Aún no tienes compras');
      expect(texto(vacio)).toContain('Buscar vuelos');
    });

    it('una página de compras que ya no existe pasa a la última', async () => {
      listar.mockReset();
      listarCompras.mockReset();
      listar.mockResolvedValue(pagina([]));
      listarCompras
        .mockResolvedValueOnce(paginaCompras([], 11, 3))
        .mockResolvedValue(paginaCompras([compraLista()], 11, 2));
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/mis-viajes?pestana=compras&pagina=3', MisViajes);
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes?pestana=compras&pagina=2');
    });
  });

  describe('cancelar compra (HU18, H1.1 y H1.3)', () => {
    const URL_COMPRAS = '/mis-viajes?pestana=compras';
    const filas = () => Array.from(el().querySelectorAll('app-tarjeta-compra'));
    const enDialogo = () => document.querySelector('.cdk-overlay-container')!;
    const botonDialogo = (t: string) =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      ).find((b) => b.textContent?.includes(t));
    const hasta = async (condicion: () => boolean) => {
      for (let i = 0; i < 100 && !condicion(); i++) {
        await new Promise((r) => setTimeout(r, 20));
        harness.detectChanges();
      }
    };
    const vistaPrevia = (parcial = {}) =>
      reserva({
        id: 'c1',
        codigo: 'R000200',
        etiqueta: 'PAGADA',
        esCompra: true,
        cancelacionCompra: {
          cancelable: true,
          motivoNoCancelable: null,
          reintegroPrevisto: { monto: '306000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
          conCheckin: false,
        },
        ...parcial,
      });
    const respuesta = {
      compra: reserva({ id: 'c1', codigo: 'R000200', etiqueta: 'CANCELADA' }),
      reintegro: { monto: '306000', tarjeta: { tipo: 'DEBITO' as const, ultimos4: '4417' } },
    };

    async function abrirCompras(compras: PaginaCompras): Promise<void> {
      await abrir(pagina([reservaLista()]), URL_COMPRAS, compras);
    }

    beforeEach(() => {
      cancelarCompra.mockReset();
      detalle.mockReset();
      detalle.mockResolvedValue(vistaPrevia());
    });
    afterEach(() => TestBed.inject(MatDialog).closeAll());

    it('H1.1: la compra cancelable tiene el botón y la que no, el motivo', async () => {
      await abrirCompras(
        paginaCompras([
          compraLista({ id: 'a', codigo: 'R000201', cancelable: false }),
          compraLista({ id: 'b', codigo: 'R000202' }),
        ]),
      );
      expect(texto(filas()[0])).toContain(
        'No se puede cancelar: el vuelo sale en menos de 1 hora.',
      );
      expect(filas()[0].querySelector('button')).toBeNull();
      expect(texto(filas()[1])).not.toContain('No se puede cancelar');
      expect(filas()[1].querySelector('button')!.textContent).toContain('Cancelar compra');
    });

    it('H1.3: confirma, avisa con «$» pegado y la tarjeta, recarga y actualiza el contador', async () => {
      await abrirCompras(paginaCompras([compraLista()], 2));
      cancelarCompra.mockResolvedValue(respuesta);
      listarCompras.mockResolvedValue(paginaCompras([], 1));
      filas()[0].querySelector('button')!.click();
      await hasta(() => botonDialogo('Cancelar compra') !== undefined);
      expect(detalle).toHaveBeenCalledWith('c1');
      expect(texto(enDialogo())).toContain('Monto que se reintegra$306.000 (100 %)');
      botonDialogo('Cancelar compra')!.click();
      await hasta(() => el().querySelector('.exito') !== null);
      await asentar();
      expect(cancelarCompra).toHaveBeenCalledWith('c1');
      const aviso = texto(el().querySelector('.exito')!);
      expect(aviso).toContain('Compra R000200 cancelada.');
      expect(aviso).toContain('Reintegramos $306.000 a Débito •••• 4417');
      expect(aviso).toContain('La compra pasó a tu historial como «Cancelada».');
      expect(listarCompras).toHaveBeenCalledTimes(2);
      expect(texto(pestana('Compras'))).toContain('Compras (1)');
    });

    it('«Volver» no llama a cancelar ni recarga', async () => {
      await abrirCompras(paginaCompras([compraLista()]));
      filas()[0].querySelector('button')!.click();
      await hasta(() => botonDialogo('Volver') !== undefined);
      botonDialogo('Volver')!.click();
      await hasta(() => document.querySelector('mat-dialog-container') === null);
      expect(cancelarCompra).not.toHaveBeenCalled();
      expect(listarCompras).toHaveBeenCalledTimes(1);
      expect(el().querySelector('.exito')).toBeNull();
    });

    it('un 409 muestra el mensaje del servidor como error y recarga', async () => {
      const mensaje =
        'No puedes cancelar esta compra. Solo se puede cancelar hasta 1 hora antes de la salida. El vuelo sale hoy a las 10:15, en menos de 1 hora.';
      cancelarCompra.mockRejectedValue(
        new HttpErrorResponse({ status: 409, error: { codigo: 'COMPRA_NO_CANCELABLE', mensaje } }),
      );
      await abrirCompras(paginaCompras([compraLista()]));
      filas()[0].querySelector('button')!.click();
      await hasta(() => botonDialogo('Cancelar compra') !== undefined);
      botonDialogo('Cancelar compra')!.click();
      await hasta(() => el().querySelector('app-aviso[tipo="error"], .aviso--error') !== null);
      await asentar();
      expect(texto(el().querySelector('.aviso--error')!)).toContain(mensaje);
      expect(listarCompras).toHaveBeenCalledTimes(2);
    });
  });

  describe('check-in (HU23-V12, V13)', () => {
    const conCheckin = (checkin: CompraLista['checkin'], parcial: Partial<CompraLista> = {}) =>
      compraLista({ checkin, ...parcial });

    it('V12: el anuncio fijo lleva al check-in rápido, también fuera de Compras', async () => {
      await abrir(pagina([reservaLista()]));
      const anuncio = el().querySelector('.anuncio')!;
      expect(texto(anuncio)).toContain('¿Quieres hacer el check-in de otro vuelo?');
      expect(texto(anuncio)).toContain('Haz tu check-in online de manera rápida aquí');
      const enlace = anuncio.querySelector<HTMLAnchorElement>('a')!;
      expect(texto(enlace)).toContain('Check-in online');
      expect(enlace.getAttribute('href')).toBe('/check-in');
    });

    it('V12: cada compra muestra «Check-in online», la fecha de apertura o «Descargar pasabordo» según su estado', async () => {
      const apertura = {
        instante: 'x',
        fecha: '06/12/2026',
        hora: '19:40',
        ciudad: 'Cali',
        zona: 'UTC-5',
      };
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=compras',
        paginaCompras([
          conCheckin(
            { estado: 'DISPONIBLE', apertura: null, conCheckin: false, pasabordos: [] },
            { id: 'a', codigo: 'R000123' },
          ),
          conCheckin(
            { estado: 'NO_HABILITADO', apertura, conCheckin: false, pasabordos: [] },
            { id: 'b', codigo: 'R000131' },
          ),
          conCheckin(
            {
              estado: 'COMPLETO',
              apertura: null,
              conCheckin: true,
              pasabordos: [{ idTiquete: 't1', nombre: 'Camila Restrepo Gil', silla: '9A' }],
            },
            { id: 'c', codigo: 'R000118' },
          ),
        ]),
      );
      const [a, b, c] = Array.from(el().querySelectorAll('app-tarjeta-compra'));
      expect(a.querySelector('a[href="/mis-viajes/a/check-in"]')?.textContent).toContain(
        'Check-in online',
      );
      expect(texto(b)).toContain(
        'El check-in abre el 06/12/2026 a las 19:40 (hora de Cali, UTC-5).',
      );
      expect(b.querySelector('a[href$="/check-in"]')).toBeNull();
      expect(texto(c)).toContain('Descargar pasabordo');
    });

    it('V13: «Descargar pasabordo» abre el diálogo con un botón por viajero y su silla', async () => {
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=compras',
        paginaCompras([
          conCheckin(
            {
              estado: 'COMPLETO',
              apertura: null,
              conCheckin: true,
              pasabordos: [
                { idTiquete: 't1', nombre: 'Camila Restrepo Gil', silla: '9A' },
                { idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '9B' },
              ],
            },
            { id: 'c', codigo: 'R000118' },
          ),
        ]),
      );
      const boton = Array.from(
        el().querySelectorAll<HTMLButtonElement>('app-tarjeta-compra button'),
      ).find((b) => b.textContent?.includes('Descargar pasabordo'))!;
      expect(boton.getAttribute('aria-label')).toBe('Descargar pasabordos de la compra R000118');
      boton.click();
      await vi.waitFor(() =>
        expect(
          document.querySelectorAll('app-dialogo-pasabordos app-boton-pasabordo'),
        ).toHaveLength(2),
      );
      const dialogo = texto(document.querySelector('app-dialogo-pasabordos')!);
      expect(dialogo).toContain('Pasabordos de la compra R000118');
      expect(dialogo).toContain('Camila Restrepo Gil');
      expect(dialogo).toContain('9A');
      expect(dialogo).toContain('Laura Gómez Ríos');
      expect(dialogo).toContain('9B');
      expect(document.querySelectorAll('app-dialogo-pasabordos app-boton-pasabordo')).toHaveLength(
        2,
      );
      TestBed.inject(MatDialog).closeAll();
    });
  });

  describe('Historial (HU19-V3, H2.1 a H2.3)', () => {
    it('F6.5: una reembolsada automáticamente lleva su etiqueta', async () => {
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=historial',
        paginaCompras([]),
        paginaHistorial([
          historialItem({ id: 'r1', codigo: 'R000600', etiqueta: 'REEMBOLSADA_AUTOMATICAMENTE' }),
        ]),
      );
      const fila = el().querySelector('app-tarjeta-historial')!;
      expect(texto(fila)).toContain('Reembolsada automáticamente');
      expect(fila.querySelector('button')).toBeNull();
    });

    const cuatro = [
      historialItem({ id: 'a', codigo: 'R000401', etiqueta: 'CANCELADA_AEROLINEA' }),
      historialItem({ id: 'b', codigo: 'R000400', etiqueta: 'VENCIDA' }),
      historialItem({ id: 'c', codigo: 'R000399', etiqueta: 'CANCELADA' }),
      historialItem({ id: 'd', codigo: 'R000398', etiqueta: 'REALIZADA' }),
    ];

    it('H2.1 y H2.2: una fila por entrada, en el orden que llega, con su etiqueta y sin acciones', async () => {
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=historial',
        paginaCompras([]),
        paginaHistorial(cuatro, 4),
      );
      expect(pestana('Historial').getAttribute('aria-checked')).toBe('true');
      expect(texto(pestana('Historial'))).toContain('Historial (4)');
      const filas = Array.from(el().querySelectorAll('app-tarjeta-historial'));
      expect(filas.map((f) => texto(f.querySelector('.codigo-reserva')!))).toEqual([
        'R000401',
        'R000400',
        'R000399',
        'R000398',
      ]);
      expect(filas.map((f) => texto(f.querySelector('app-insignia-reserva')!).trim())).toEqual([
        'errorCancelada por la aerolínea',
        'event_busyVencida',
        'blockCancelada',
        'check_circleRealizada',
      ]);
      expect(el().querySelectorAll('app-tarjeta-historial button').length).toBe(0);
      expect(listarHistorial).toHaveBeenCalledWith(1);
    });

    it('H2.3: con 27 entradas dice «Mostrando 1–10 de 27 · más recientes primero» y pagina', async () => {
      const diez = (desde: number, n = 10) =>
        Array.from({ length: n }, (_, i) =>
          historialItem({ id: `h${desde + i}`, codigo: `R${String(500 + desde + i)}` }),
        );
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=historial',
        paginaCompras([]),
        paginaHistorial(diez(0), 27),
      );
      expect(texto(el().querySelector('.mis-viajes__conteo')!)).toBe(
        'Mostrando 1–10 de 27 · más recientes primero',
      );
      expect(el().querySelectorAll('app-tarjeta-historial').length).toBe(10);
      expect(el().querySelector('nav[aria-label="Páginas del historial"]')).not.toBeNull();
      listarHistorial.mockResolvedValue(paginaHistorial(diez(20, 7), 27, 3));
      const tres = Array.from(
        el().querySelectorAll<HTMLButtonElement>('app-paginador-numerado button'),
      ).find((b) => b.textContent?.trim() === '3')!;
      tres.click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes?pestana=historial&pagina=3');
      expect(listarHistorial).toHaveBeenLastCalledWith(3);
      expect(listar).toHaveBeenLastCalledWith(1);
      expect(el().querySelectorAll('app-tarjeta-historial').length).toBe(7);
      expect(texto(el().querySelector('.mis-viajes__conteo')!)).toBe(
        'Mostrando 21–27 de 27 · más recientes primero',
      );
    });

    it('cada fila enlaza a su detalle', async () => {
      await abrir(
        pagina([]),
        '/mis-viajes?pestana=historial&pagina=2',
        paginaCompras([]),
        paginaHistorial([historialItem()], 12, 2),
      );
      expect(listarHistorial).toHaveBeenCalledWith(2);
      expect(el().querySelector('app-tarjeta-historial a')!.getAttribute('href')).toBe(
        '/mis-viajes/h1',
      );
    });

    it('H2.3: sin entradas muestra el vacío de HU19-V4 y sin conteo', async () => {
      await abrir(pagina([reservaLista()]), '/mis-viajes?pestana=historial');
      const vacio = el().querySelector('.vacio')!;
      expect(texto(vacio)).toContain('Tu historial está vacío');
      expect(texto(vacio)).toContain(
        'Aquí aparecerán tus reservas vencidas o canceladas y los vuelos que ya realizaste.',
      );
      expect(el().querySelector('.mis-viajes__conteo')).toBeNull();
      expect(texto(pestana('Historial'))).toContain('Historial (0)');
    });

    it('una página del historial que ya no existe pasa a la última', async () => {
      listar.mockReset();
      listarCompras.mockReset();
      listar.mockResolvedValue(pagina([]));
      listarCompras.mockResolvedValue(paginaCompras([]));
      listarHistorial
        .mockResolvedValueOnce(paginaHistorial([], 11, 4))
        .mockResolvedValue(paginaHistorial([historialItem()], 11, 2));
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/mis-viajes?pestana=historial&pagina=4', MisViajes);
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes?pestana=historial&pagina=2');
    });

    it('un error de red en el historial se muestra y permite reintentar', async () => {
      listar.mockReset();
      listarCompras.mockReset();
      listar.mockResolvedValue(pagina([]));
      listarCompras.mockResolvedValue(paginaCompras([]));
      listarHistorial.mockReset();
      listarHistorial.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/mis-viajes?pestana=historial', MisViajes);
      await asentar();
      expect(texto()).toContain('No hay conexión con el servidor.');
      listarHistorial.mockResolvedValue(paginaHistorial([historialItem()]));
      Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
        .find((b) => b.textContent?.includes('Reintentar'))!
        .click();
      await asentar();
      expect(el().querySelectorAll('app-tarjeta-historial').length).toBe(1);
    });
  });

  it('R5.2: lista las tarjetas en el orden que llega y cada una ofrece «Pagar» y «Cancelar»', async () => {
    await abrir(
      pagina([
        reservaLista({ id: 'a', codigo: 'R000130' }),
        reservaLista({ id: 'b', codigo: 'R000129' }),
      ]),
    );
    expect(listar).toHaveBeenCalledWith(1);
    expect(tarjetas().map((t) => texto(t.querySelector('.codigo-reserva')!))).toEqual([
      'R000130',
      'R000129',
    ]);
    const pagar = Array.from(
      el().querySelectorAll<HTMLAnchorElement>('app-tarjeta-reserva a[aria-label^="Pagar"]'),
    );
    expect(pagar.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Pagar la reserva R000130',
      'Pagar la reserva R000129',
    ]);
    expect(pagar.map((a) => a.getAttribute('href'))).toEqual([
      '/pago?reservas=a',
      '/pago?reservas=b',
    ]);
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(texto(el().querySelector('h1')!)).toBe('Mis viajes');
  });

  it('R5.4: con 12 reservas muestra 10 y el paginador; la página 2 pide ?pagina=2', async () => {
    await abrir(pagina(doce(1, 10), 12));
    expect(tarjetas().length).toBe(10);
    expect(texto(el().querySelector('mat-button-toggle')!)).toContain('Reservas (12)');
    const paginador = el().querySelector('app-paginador-numerado')!;
    expect(paginador).not.toBeNull();
    const dos = Array.from(paginador.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === '2',
    )!;
    listar.mockResolvedValue(pagina(doce(11, 2), 12, 2));
    dos.click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/mis-viajes?pagina=2');
    expect(listar).toHaveBeenLastCalledWith(2);
    expect(tarjetas().length).toBe(2);
  });

  it('abre directamente la página de ?pagina=', async () => {
    await abrir(pagina(doce(11, 2), 12, 2), '/mis-viajes?pagina=2');
    expect(listar).toHaveBeenCalledWith(2);
    expect(tarjetas().length).toBe(2);
  });

  it('con 10 reservas o menos no hay paginador de más páginas', async () => {
    await abrir(pagina(doce(1, 3)));
    const paginas = Array.from(el().querySelectorAll('app-paginador-numerado button')).filter((b) =>
      /^\d+$/.test(b.textContent?.trim() ?? ''),
    );
    expect(paginas.length).toBeLessThanOrEqual(1);
  });

  it('una página que ya no existe pasa a la última', async () => {
    listar.mockReset();
    listar.mockResolvedValueOnce(pagina([], 11, 3)).mockResolvedValue(pagina(doce(11, 1), 11, 2));
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/mis-viajes?pagina=3', MisViajes);
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/mis-viajes?pagina=2');
    expect(tarjetas().length).toBe(1);
  });

  it('R5.5: sin reservas vigentes muestra el vacío con el enlace a buscar vuelos', async () => {
    await abrir(pagina([]));
    const vacio = el().querySelector('.vacio')!;
    expect(texto(vacio)).toContain('No tienes reservas vigentes');
    expect(texto(vacio)).toContain('Reserva un vuelo para guardar tus cupos por 24 horas.');
    const enlace = Array.from(vacio.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Buscar vuelos'),
    );
    expect(enlace?.getAttribute('href')).toBe('/vuelos');
    expect(texto(el().querySelector('mat-button-toggle')!)).toContain('Reservas (0)');
    expect(tarjetas().length).toBe(0);
  });

  it('un error de carga muestra el mensaje y permite reintentar', async () => {
    await abrir(new HttpErrorResponse({ status: 0 }));
    expect(texto()).toContain('No hay conexión con el servidor.');
    listar.mockResolvedValue(pagina(doce(1, 1)));
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Reintentar'))!
      .click();
    await asentar();
    expect(tarjetas().length).toBe(1);
  });

  describe('cancelar (R6.1 a R6.4)', () => {
    const botonesCancelar = () =>
      Array.from(el().querySelectorAll<HTMLButtonElement>('app-tarjeta-reserva button'));
    const enDialogo = () => document.querySelector('.cdk-overlay-container')!;
    const botonDialogo = (t: string) =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      ).find((b) => b.textContent?.includes(t))!;
    const esperar = () => new Promise((r) => setTimeout(r, 40));
    /** Espera a que se cumpla algo (los diálogos cierran tras su animación de salida). */
    const hasta = async (condicion: () => boolean) => {
      for (let i = 0; i < 100 && !condicion(); i++) {
        await new Promise((r) => setTimeout(r, 20));
        harness.detectChanges();
      }
    };
    const textoDialogos = () => document.querySelector('.cdk-overlay-container')?.textContent ?? '';
    const MENSAJE =
      'La reserva R000130 ya venció. Superó su plazo de pago (17/11/2026 a las 09:41). Ya no se puede cancelar.';

    async function abrirDialogo(): Promise<void> {
      botonesCancelar()[0].click();
      await esperar();
      await asentar();
    }

    beforeEach(async () => {
      cancelar.mockReset();
      await abrir(
        pagina([
          reservaLista({ id: 'a', codigo: 'R000130' }),
          reservaLista({ id: 'b', codigo: 'R000129' }),
        ]),
      );
    });

    afterEach(() => TestBed.inject(MatDialog).closeAll());

    it('cada tarjeta tiene «Cancelar» con nombre accesible', () => {
      expect(botonesCancelar().map((b) => b.getAttribute('aria-label'))).toEqual([
        'Cancelar la reserva R000130',
        'Cancelar la reserva R000129',
      ]);
    });

    it('R6.1: el diálogo muestra los datos y el aviso, con el foco en «Volver»', async () => {
      await abrirDialogo();
      await hasta(() => enDialogo().contains(document.activeElement));
      const d = texto(enDialogo());
      expect(d).toContain('¿Cancelar esta reserva?');
      expect(d).toContain('R000130');
      expect(d).toContain('1055 · Medellín → Bogotá');
      expect(d).toContain('26/11/2026 · 06:40');
      expect(d).toContain('Económica');
      expect(d).toContain('$306.000');
      expect(d).toContain(
        'Se liberan los cupos y no se puede deshacer. Como no has pagado, no hay cobro ni reintegro.',
      );
      expect(enDialogo().contains(document.activeElement)).toBe(true);
    });

    it('R6.2: «Volver» cierra sin llamar a la API ni recargar', async () => {
      await abrirDialogo();
      botonDialogo('Volver').click();
      await esperar();
      await asentar();
      expect(cancelar).not.toHaveBeenCalled();
      expect(listar).toHaveBeenCalledTimes(1);
      expect(el().querySelector('.exito')).toBeNull();
    });

    it('R6.3 y H3.1: al confirmar avisa que pasó al historial como «Cancelada», recarga y actualiza el contador', async () => {
      cancelar.mockResolvedValue({ id: 'a', codigo: 'R000130', etiqueta: 'CANCELADA' });
      listar.mockResolvedValue(pagina([reservaLista({ id: 'b', codigo: 'R000129' })]));
      await abrirDialogo();
      botonDialogo('Cancelar reserva').click();
      await hasta(() => el().querySelector('.exito') !== null);
      await asentar();
      expect(cancelar).toHaveBeenCalledWith('a');
      expect(listar).toHaveBeenCalledTimes(2);
      const aviso = texto(el().querySelector('.exito')!);
      expect(aviso).toContain(
        'Reserva R000130 cancelada. Liberamos los cupos. La reserva pasó a tu historial como «Cancelada».',
      );
      expect(tarjetas().length).toBe(1);
      expect(texto(el().querySelector('mat-button-toggle')!)).toContain('Reservas (1)');
    });

    it('el botón queda deshabilitado mientras procesa y no envía dos veces', async () => {
      let resolver!: (v: unknown) => void;
      cancelar.mockReturnValue(new Promise((r) => (resolver = r)));
      await abrirDialogo();
      const boton = botonDialogo('Cancelar reserva');
      boton.click();
      boton.click();
      await asentar();
      expect(cancelar).toHaveBeenCalledTimes(1);
      expect(botonDialogo('Cancelando').disabled).toBe(true);
      resolver({ id: 'a', codigo: 'R000130' });
      await esperar();
      await asentar();
    });

    it('R6.4 y H3.2: RESERVA_VENCIDA abre «La reserva ya venció» con solo «Ver historial», que abre la pestaña Historial', async () => {
      cancelar.mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: { codigo: 'RESERVA_VENCIDA', mensaje: MENSAJE },
        }),
      );
      await abrirDialogo();
      botonDialogo('Cancelar reserva').click();
      await hasta(() => textoDialogos().includes('La reserva ya venció'));
      await asentar();
      const d = texto(enDialogo());
      expect(d).toContain('La reserva ya venció');
      expect(d).toContain(MENSAJE);
      const botones = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      );
      expect(botones.map((b) => b.textContent?.trim())).toEqual(['Ver historial']);
      listarHistorial.mockResolvedValue(
        paginaHistorial([historialItem({ etiqueta: 'VENCIDA', codigo: 'R000130' })]),
      );
      botones[0].click();
      await hasta(() => TestBed.inject(Router).url === '/mis-viajes?pestana=historial');
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes?pestana=historial');
      expect(pestana('Historial').getAttribute('aria-checked')).toBe('true');
      const fila = el().querySelector('app-tarjeta-historial')!;
      expect(texto(fila)).toContain('R000130');
      expect(texto(fila)).toContain('Vencida');
      expect(el().querySelector('.exito')).toBeNull();
    });

    it('otros errores se muestran en el diálogo, que sigue abierto para reintentar', async () => {
      cancelar.mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: {
            codigo: 'RESERVA_NO_CANCELABLE',
            mensaje: 'La reserva R000130 ya está cancelada.',
          },
        }),
      );
      await abrirDialogo();
      botonDialogo('Cancelar reserva').click();
      await esperar();
      await asentar();
      expect(texto(enDialogo())).toContain('La reserva R000130 ya está cancelada.');
      expect(botonDialogo('Cancelar reserva').disabled).toBe(false);
    });
  });
});
