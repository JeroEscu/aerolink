import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { CompraLista, PaginaCompras, PaginaReservas } from '../../core/modelos/reserva';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { compraLista, reserva, reservaLista } from '../../core/reservas/reservas-prueba';
import { ID_AVISO_PESTANAS, MisViajes, paginaDeUrl, pestanaDeUrl } from './mis-viajes';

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

const doce = (desde: number, cuantas: number) =>
  Array.from({ length: cuantas }, (_, i) =>
    reservaLista({ id: `id-${desde + i}`, codigo: `R${String(desde + i).padStart(6, '0')}` }),
  );

describe('MisViajes (HU-15, R5; HU-16, R6)', () => {
  const listar = vi.fn();
  const listarCompras = vi.fn();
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
  ): Promise<void> {
    listar.mockReset();
    listarCompras.mockReset();
    listarCompras.mockResolvedValue(compras);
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
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'mis-viajes', component: MisViajes }]),
        {
          provide: ReservasApiService,
          useValue: { listar, listarCompras, cancelar, cancelarCompra, detalle },
        },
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

  it('pestanaDeUrl: solo «compras» abre Compras', () => {
    expect(pestanaDeUrl('compras')).toBe('COMPRAS');
    expect(pestanaDeUrl(null)).toBe('RESERVAS');
    expect(pestanaDeUrl('historial')).toBe('RESERVAS');
    expect(pestanaDeUrl('')).toBe('RESERVAS');
  });

  describe('pestañas (C7)', () => {
    beforeEach(() =>
      abrir(
        pagina([reservaLista(), reservaLista({ id: 'otra', codigo: 'R000124' })]),
        '/mis-viajes',
        paginaCompras([compraLista(), compraLista({ id: 'c2', codigo: 'R000201' })], 3),
      ),
    );

    it('tres pestañas con los dos contadores y Reservas activa', () => {
      const grupo = el().querySelector('mat-button-toggle-group')!;
      expect(grupo.getAttribute('aria-label')).toBe('Secciones de Mis viajes');
      expect(pestanas().map((b) => texto(b).trim())).toEqual([
        'Reservas (2)',
        'Compras (3)',
        'Historial',
      ]);
      expect(pestana('Reservas').getAttribute('aria-checked')).toBe('true');
    });

    it('Compras está habilitada; Historial sigue deshabilitada pero accesible y descrita', () => {
      expect(pestana('Compras').getAttribute('aria-disabled')).not.toBe('true');
      const b = pestana('Historial');
      expect(b.getAttribute('aria-disabled')).toBe('true');
      expect(b.disabled).toBe(false);
      expect(b.tabIndex).toBeGreaterThanOrEqual(0);
      expect(b.getAttribute('aria-describedby')).toBe(ID_AVISO_PESTANAS);
      b.focus();
      expect(document.activeElement).toBe(b);
    });

    it('el aviso de Historial dice que llega pronto', () => {
      const aviso = el().querySelector(`#${ID_AVISO_PESTANAS}`);
      expect(aviso).not.toBeNull();
      expect(texto(aviso!)).toContain('El historial llega pronto.');
    });

    it('pulsar Historial no hace nada', () => {
      pestana('Historial').click();
      expect(pestana('Reservas').getAttribute('aria-checked')).toBe('true');
      expect(pestana('Historial').getAttribute('aria-checked')).not.toBe('true');
    });

    it('al abrir pide las dos listas (para los dos contadores)', () => {
      expect(listar).toHaveBeenCalledWith(1);
      expect(listarCompras).toHaveBeenCalledWith(1);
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
        'No puedes cancelar esta compra. Solo se puede cancelar hasta 1 hora antes de la salida y este vuelo sale hoy a las 10:15, en menos de 1 hora.';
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

    it('R6.3: al confirmar avisa sin mencionar el historial, recarga y actualiza el contador', async () => {
      cancelar.mockResolvedValue({ id: 'a', codigo: 'R000130', etiqueta: 'CANCELADA' });
      listar.mockResolvedValue(pagina([reservaLista({ id: 'b', codigo: 'R000129' })]));
      await abrirDialogo();
      botonDialogo('Cancelar reserva').click();
      await hasta(() => el().querySelector('.exito') !== null);
      await asentar();
      expect(cancelar).toHaveBeenCalledWith('a');
      expect(listar).toHaveBeenCalledTimes(2);
      const aviso = texto(el().querySelector('.exito')!);
      expect(aviso).toContain('Reserva R000130 cancelada. Liberamos los cupos.');
      expect(aviso).not.toContain('istorial');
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

    it('R6.4: RESERVA_VENCIDA abre «La reserva ya venció» con solo «Entendido», que recarga', async () => {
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
      expect(d).not.toContain('istorial');
      const botones = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      );
      expect(botones.map((b) => b.textContent?.trim())).toEqual(['Entendido']);
      expect(listar).toHaveBeenCalledTimes(1);
      listar.mockResolvedValue(pagina([reservaLista({ id: 'b', codigo: 'R000129' })]));
      botones[0].click();
      await hasta(() => listar.mock.calls.length === 2);
      await asentar();
      expect(listar).toHaveBeenCalledTimes(2);
      expect(tarjetas().length).toBe(1);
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
