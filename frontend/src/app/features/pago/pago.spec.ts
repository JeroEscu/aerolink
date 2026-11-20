import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { CarritoApiService } from '../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { Tarjeta } from '../../core/modelos/billetera';
import { ContinuacionCarrito, VueloContinuacion } from '../../core/modelos/carrito';
import { Cotizacion, ViajeroEntrada, VueloCotizado } from '../../core/modelos/reserva';
import { PagosApiService } from '../../core/pagos/pagos-api.service';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { reserva } from '../../core/reservas/reservas-prueba';
import { RecorridoCarritoService } from '../carrito/recorrido-carrito.service';
import { Pago } from './pago';
import { PagoEnCursoService } from './pago-en-curso.service';

const hora = (h: string, ciudad: string, fecha = '23/11/2026') => ({
  instante: '2026-11-21T12:00:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function vuelo(
  codigo: number,
  origen: string,
  destino: string,
  parcial: Partial<VueloContinuacion> = {},
): VueloContinuacion {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen,
    destino,
    salida: hora('07:30', origen),
    llegada: hora('08:35', destino),
    duracionMinutos: 65,
    clase: 'ECONOMICA',
    precioTiquete: '165000',
    porcentajeDescuento: 0,
    subtotal: '330000',
    vencimientoEstimado: '2026-11-24T14:41:00.000Z',
    idItem: `item-${codigo}`,
    pasajeros: 2,
    ...parcial,
  };
}

const COT_CARRITO: ContinuacionCarrito = {
  vuelos: [
    vuelo(1056, 'Bogotá', 'Medellín'),
    vuelo(1055, 'Medellín', 'Bogotá', {
      precioTiquete: '153000',
      porcentajeDescuento: 10,
      subtotal: '306000',
    }),
  ],
  total: '636000',
};

const COT_DIRECTO: Cotizacion = {
  vuelos: [
    vuelo(1001, 'Pereira', 'Bogotá', { subtotal: '420000', precioTiquete: '210000' }),
  ] as VueloCotizado[],
  total: '420000',
};

const viajero = (n: number): ViajeroEntrada => ({
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: n === 1 ? '1088254763' : '1088254770',
  nombres: n === 1 ? 'Camila' : 'Julián',
  apellidos: 'Restrepo Gil',
  fechaNacimiento: '1990-05-04',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'camila@example.test',
  nombreContacto: 'Julián Restrepo',
  telefonoContacto: '3109876543',
});

const tarjeta = (parcial: Partial<Tarjeta> = {}): Tarjeta => ({
  id: 't-debito',
  tipo: 'DEBITO',
  ultimos4: '4417',
  titular: 'Camila Restrepo',
  vencimiento: '2028-08',
  vencida: false,
  saldo: '1485000',
  ...parcial,
});

const TARJETAS: Tarjeta[] = [
  tarjeta(),
  tarjeta({
    id: 't-credito',
    tipo: 'CREDITO',
    ultimos4: '9032',
    vencimiento: '2029-03',
    saldo: '320000',
  }),
  tarjeta({
    id: 't-vencida',
    ultimos4: '2288',
    vencimiento: '2026-05',
    vencida: true,
    saldo: '285000',
  }),
];

const ID_A = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_B = '4a3c9d2f-6b5e-4f70-8c8b-2d3e4f5a6b7c';

const error = (estado: number, codigo: string, mensaje: string, errores?: unknown) =>
  new HttpErrorResponse({ status: estado, error: { codigo, mensaje, errores } });

@Component({ template: '' })
class Vacia {}

describe('Pago (HU-17, C4)', () => {
  const consultar = vi.fn();
  const pagarCarrito = vi.fn();
  const pagarDirecto = vi.fn();
  const pagarReservas = vi.fn();
  const detalle = vi.fn();
  const cotizar = vi.fn();
  const continuar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const botonPagar = () =>
    el().querySelector<HTMLButtonElement>('.pagar__boton:not(.pagar__volver)')!;
  const botonVolver = () => el().querySelector<HTMLButtonElement>('.pagar__volver')!;
  const radios = () => Array.from(el().querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const aviso = (clase: string) => el().querySelector(clase);
  const servicio = () => TestBed.inject(PagoEnCursoService);

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  function prepararCarrito(): void {
    const viajeros = new Map([
      ['item-1056', [viajero(1), viajero(2)]],
      ['item-1055', [viajero(1), viajero(2)]],
    ]);
    servicio().iniciarCarrito(COT_CARRITO, viajeros);
  }

  async function abrir(
    url: string,
    preparar: () => void = () => undefined,
    tarjetas: Tarjeta[] = TARJETAS,
  ): Promise<void> {
    consultar.mockResolvedValue({ menorDeEdad: false, tarjetas });
    preparar();
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await asentar();
  }

  beforeEach(() => {
    for (const f of [
      consultar,
      pagarCarrito,
      pagarDirecto,
      pagarReservas,
      detalle,
      cotizar,
      continuar,
    ]) {
      f.mockReset();
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'pago', component: Pago },
          { path: 'pago/confirmada', component: Vacia },
          { path: 'carrito', component: Vacia },
          { path: 'reservar/viajeros', component: Vacia },
          { path: 'reservar/confirmar', component: Vacia },
          { path: 'mis-viajes', component: Vacia },
          { path: 'vuelos', component: Vacia },
          { path: 'billetera/registrar-tarjeta', component: Vacia },
          { path: 'billetera/tarjetas/:id/recargar', component: Vacia },
        ]),
        { provide: BilleteraApiService, useValue: { consultar } },
        { provide: PagosApiService, useValue: { pagarCarrito, pagarDirecto, pagarReservas } },
        { provide: ReservasApiService, useValue: { detalle, cotizar } },
        { provide: CarritoApiService, useValue: { continuar, cantidad: vi.fn() } },
      ],
    });
  });

  describe('C4.1: la pantalla (HU17-V9)', () => {
    beforeEach(() => abrir('/pago?origen=carrito', prepararCarrito));

    it('«Tu compra» lista cada vuelo con fecha, clase, pasajeros × precio y subtotal', () => {
      expect(texto(el().querySelector('h1')!)).toBe('Pagar');
      const lineas = Array.from(el().querySelectorAll('.linea')).map((l) => texto(l));
      expect(lineas[0]).toContain('Vuelo 1056 · Bogotá → Medellín');
      expect(lineas[0]).toContain('23/11/2026 · 07:30 · Económica');
      expect(lineas[0]).toContain('2 pasajeros × $ 165.000');
      expect(lineas[0]).toContain('$ 330.000');
      expect(lineas[1]).toContain('2 pasajeros × $ 153.000');
      expect(lineas[1]).toContain('$ 306.000');
    });

    it('«Pagar con» muestra las tarjetas con tipo, últimos 4, vencimiento y saldo; la vencida, deshabilitada', () => {
      const opciones = Array.from(el().querySelectorAll('.opcion')).map((o) => texto(o));
      expect(opciones[0]).toContain('Débito •••• 4417');
      expect(opciones[0]).toContain('Vence 08/2028');
      expect(opciones[0]).toContain('Saldo $ 1.485.000');
      expect(opciones[1]).toContain('Crédito •••• 9032');
      expect(opciones[2]).toContain('Venció 05/2026');
      expect(opciones[2]).toContain('Vencida');
      expect(radios().map((r) => r.disabled)).toEqual([false, false, true]);
      expect(texto()).not.toMatch(/\d{16}/);
    });

    it('viene elegida la primera vigente, con el total, «Pagar $ total» y la línea de ayuda', () => {
      expect(radios().map((r) => r.checked)).toEqual([true, false, false]);
      expect(texto(el().querySelector('.total')!)).toContain('Total a pagar$ 636.000');
      expect(texto(botonPagar())).toContain('Pagar $ 636.000');
      expect(botonPagar().disabled).toBe(false);
      expect(texto()).toContain(
        'Pagas todo con una sola tarjeta. Si algo falla, no se cobra nada.',
      );
      expect(botonVolver().textContent).toContain('Volver al carrito');
    });

    it('elegir otra tarjeta la marca', async () => {
      radios()[1].click();
      await asentar();
      expect(radios().map((r) => r.checked)).toEqual([false, true, false]);
    });
  });

  it('la tarjeta preferida (la nueva o la recargada) viene elegida', async () => {
    await abrir('/pago?origen=carrito', () => {
      prepararCarrito();
      servicio().tarjetaPreferida.set('t-credito');
    });
    expect(radios().map((r) => r.checked)).toEqual([false, true, false]);
  });

  it('una tarjeta preferida vencida o desconocida se ignora', async () => {
    await abrir('/pago?origen=carrito', () => {
      prepararCarrito();
      servicio().tarjetaPreferida.set('t-vencida');
    });
    expect(radios().map((r) => r.checked)).toEqual([true, false, false]);
  });

  describe('C4.5: sin tarjetas vigentes (HU17-V10)', () => {
    it('muestra «No tienes tarjetas registradas», «Registrar una tarjeta» y «Pagar» deshabilitado', async () => {
      await abrir('/pago?origen=carrito', prepararCarrito, []);
      const vacio = el().querySelector('.sin-tarjetas')!;
      expect(texto(vacio)).toContain('No tienes tarjetas registradas');
      expect(botonPagar().disabled).toBe(true);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      Array.from(vacio.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Registrar una tarjeta'))!
        .click();
      expect(navegar).toHaveBeenCalledWith(['/billetera/registrar-tarjeta'], {
        queryParams: { volver: '/pago?origen=carrito' },
      });
    });

    it('con todas vencidas dice que no tiene vigentes y las deja deshabilitadas', async () => {
      await abrir('/pago?origen=carrito', prepararCarrito, [tarjeta({ vencida: true })]);
      expect(texto(el().querySelector('.sin-tarjetas')!)).toContain('No tienes tarjetas vigentes');
      expect(botonPagar().disabled).toBe(true);
      expect(radios()[0].disabled).toBe(true);
    });
  });

  describe('C4.2: pagar desde el carrito', () => {
    const exito = {
      compras: [{ id: 'r1' }, { id: 'r2' }],
      total: '636000',
      tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
    };

    it('envía la tarjeta y los ítems con su precio y viajeros, limpia y navega a la confirmada sin historial', async () => {
      pagarCarrito.mockResolvedValue(exito);
      await abrir('/pago?origen=carrito', prepararCarrito);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
      const refrescar = vi.spyOn(TestBed.inject(ContadorCarritoService), 'refrescar');
      botonPagar().click();
      await asentar();
      expect(pagarCarrito).toHaveBeenCalledWith({
        idTarjeta: 't-debito',
        items: [
          { id: 'item-1056', precioTiquete: '165000', viajeros: [viajero(1), viajero(2)] },
          { id: 'item-1055', precioTiquete: '153000', viajeros: [viajero(1), viajero(2)] },
        ],
      });
      expect(navegar).toHaveBeenCalledWith(['/pago/confirmada'], {
        queryParams: { ids: 'r1,r2' },
        replaceUrl: true,
        state: { tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
      });
      expect(servicio().datos()).toBeNull();
      expect(TestBed.inject(RecorridoCarritoService).cotizacion()).toBeNull();
      expect(refrescar).toHaveBeenCalled();
    });

    it('mientras paga queda deshabilitado, con «Pagando…», y no se envía dos veces', async () => {
      let resolver!: (v: unknown) => void;
      pagarCarrito.mockReturnValue(new Promise((r) => (resolver = r)));
      await abrir('/pago?origen=carrito', prepararCarrito);
      botonPagar().click();
      await asentar();
      expect(botonPagar().disabled).toBe(true);
      expect(botonPagar().getAttribute('aria-busy')).toBe('true');
      expect(texto(botonPagar())).toContain('Pagando…');
      expect(radios().every((r) => r.disabled)).toBe(true);
      botonPagar().click();
      expect(pagarCarrito).toHaveBeenCalledTimes(1);
      resolver(exito);
      await asentar();
    });

    it('al recargar la página (sin datos en memoria) vuelve al carrito sin cobrar nada', async () => {
      await abrir('/pago?origen=carrito');
      expect(TestBed.inject(Router).url).toBe('/carrito');
      expect(pagarCarrito).not.toHaveBeenCalled();
    });
  });

  describe('C4.3: compra directa', () => {
    const URL =
      '/pago?ida=1001&claseIda=ECONOMICA&pasajeros=2&volver=%2Fvuelos%3Fviaje%3DSOLO_IDA%26ida%3D1001';
    const preparar = () =>
      servicio().iniciarDirecto(
        {
          pasajeros: 2,
          vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
          volver: '/vuelos?viaje=SOLO_IDA&ida=1001',
        },
        COT_DIRECTO,
        [viajero(1), viajero(2)],
      );

    it('muestra la compra y paga con los vuelos y viajeros', async () => {
      pagarDirecto.mockResolvedValue({
        compras: [{ id: 'r1' }],
        total: '420000',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      });
      await abrir(URL, preparar);
      expect(texto(el().querySelector('.linea')!)).toContain('Vuelo 1001 · Pereira → Bogotá');
      expect(botonVolver().textContent).toContain('Volver');
      expect(botonVolver().textContent).not.toContain('carrito');
      botonPagar().click();
      await asentar();
      expect(pagarDirecto).toHaveBeenCalledWith({
        idTarjeta: 't-debito',
        vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '210000' }],
        viajeros: [viajero(1), viajero(2)],
      });
    });

    it('«Volver» regresa al paso final con los mismos parámetros', async () => {
      await abrir(URL, preparar);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      botonVolver().click();
      const [ruta, extras] = navegar.mock.calls[0] as [
        string[],
        { queryParams: Record<string, string> },
      ];
      expect(ruta).toEqual(['/reservar/confirmar']);
      expect(extras.queryParams).toMatchObject({
        ida: '1001',
        claseIda: 'ECONOMICA',
        pasajeros: '2',
      });
    });

    it('al recargar vuelve al formulario de viajeros con los mismos parámetros', async () => {
      await abrir(URL);
      expect(TestBed.inject(Router).url).toContain('/reservar/viajeros?ida=1001');
    });

    it('sin viaje válido en la URL manda a la búsqueda', async () => {
      await abrir('/pago?ida=abc');
      expect(TestBed.inject(Router).url).toBe('/vuelos');
    });
  });

  describe('C4.4: pagar reservas vigentes (HU17-V15)', () => {
    const vigente = (id: string, codigo: string, parcial = {}) =>
      reserva({ id, codigo, puedePagar: true, precioActualTiquete: null, ...parcial });

    it('título con el código, «Pagas antes del…» sin la advertencia, y paga conservando los ids', async () => {
      detalle.mockResolvedValue(vigente(ID_A, 'R000123'));
      pagarReservas.mockResolvedValue({
        compras: [{ id: ID_A }],
        total: '306000',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      });
      await abrir(`/pago?reservas=${ID_A}`);
      expect(detalle).toHaveBeenCalledWith(ID_A);
      expect(texto(el().querySelector('h1')!)).toBe('Pagar reserva R000123');
      const reservaAviso = texto(el().querySelector('.compra__reserva')!);
      expect(reservaAviso).toContain('Reserva R000123');
      expect(reservaAviso).toContain('Pagas antes del 17/11/2026 a las 09:41.');
      expect(texto()).not.toContain('Si no pagas a tiempo');
      expect(texto(el().querySelector('.linea')!)).toContain('2 pasajeros × $ 153.000');
      expect(botonVolver().textContent).toContain('Volver a Mis viajes');
      expect(texto(botonPagar())).toContain('Pagar $ 306.000');
      botonPagar().click();
      await asentar();
      expect(pagarReservas).toHaveBeenCalledWith({ idTarjeta: 't-debito', reservas: [ID_A] });
    });

    it('con varias reservas dice «Pagar reservas» y suma sus totales', async () => {
      detalle.mockImplementation(async (id: string) =>
        id === ID_A ? vigente(ID_A, 'R000123') : vigente(ID_B, 'R000124', { total: '330000' }),
      );
      await abrir(`/pago?reservas=${ID_A},${ID_B}`);
      expect(texto(el().querySelector('h1')!)).toBe('Pagar reservas');
      expect(el().querySelectorAll('.compra__reserva').length).toBe(2);
      expect(texto(el().querySelector('.total')!)).toContain('$ 636.000');
    });

    it('avisa del precio congelado si el precio actual del vuelo es otro', async () => {
      detalle.mockResolvedValue(vigente(ID_A, 'R000123', { precioActualTiquete: '170000' }));
      await abrir(`/pago?reservas=${ID_A}`);
      expect(texto()).toContain(
        'Pagas el precio que congelaste al reservar: $ 153.000 por tiquete. El precio actual del vuelo es $ 170.000.',
      );
    });

    it('no avisa del precio congelado si el precio actual es el mismo', async () => {
      detalle.mockResolvedValue(vigente(ID_A, 'R000123', { precioActualTiquete: '153000' }));
      await abrir(`/pago?reservas=${ID_A}`);
      expect(texto()).not.toContain('Pagas el precio que congelaste');
    });

    it('una reserva vencida no se puede pagar: aviso de error y «Pagar» deshabilitado', async () => {
      detalle.mockResolvedValue(
        vigente(ID_A, 'R000123', { puedePagar: false, etiqueta: 'VENCIDA' }),
      );
      await abrir(`/pago?reservas=${ID_A}`);
      expect(texto(el().querySelector('.pago__error')!)).toContain('La reserva R000123 ya venció.');
      expect(botonPagar().disabled).toBe(true);
    });

    it('un id ajeno (404) muestra el mensaje del servidor y «Volver a Mis viajes»', async () => {
      detalle.mockRejectedValue(error(404, 'NO_ENCONTRADO', 'No encontramos esa reserva.'));
      await abrir(`/pago?reservas=${ID_A}`);
      expect(texto(el().querySelector('.carga-error')!)).toContain('No encontramos esa reserva.');
      expect(texto(el().querySelector('.carga-error')!)).toContain('Volver a Mis viajes');
    });

    it('sin ids válidos manda a Mis viajes', async () => {
      await abrir('/pago?reservas=malo');
      expect(TestBed.inject(Router).url).toBe('/mis-viajes');
    });

    it('se puede recargar: las reservas se cargan por id', async () => {
      detalle.mockResolvedValue(vigente(ID_A, 'R000123'));
      await abrir(`/pago?reservas=${ID_A}`);
      expect(servicio().datos()?.origen).toBe('RESERVAS');
      expect(el().querySelectorAll('.linea').length).toBe(1);
    });
  });

  describe('C4.5: saldo insuficiente (HU17-V11)', () => {
    it('no cambia nada: dice cuánto falta, «No se cobró nada.» y ofrece recargar esa tarjeta', async () => {
      pagarCarrito.mockRejectedValue(
        error(
          409,
          'SALDO_INSUFICIENTE',
          'Tu saldo no alcanza. Con Crédito •••• 9032 te faltan $ 316.000 para pagar.',
        ),
      );
      await abrir('/pago?origen=carrito', prepararCarrito);
      radios()[1].click();
      await asentar();
      botonPagar().click();
      await asentar();
      const e = texto(el().querySelector('.pago__error')!);
      expect(e).toContain(
        'Tu saldo no alcanza. Con Crédito •••• 9032 te faltan $ 316.000 para pagar.',
      );
      expect(e).toContain('No se cobró nada.');
      expect(el().querySelector('.pago__error')!.getAttribute('role')).toBe('alert');
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      Array.from(el().querySelectorAll('.pago__error button'))
        .find((b) => b.textContent?.includes('Recargar esta tarjeta'))!
        .dispatchEvent(new Event('click'));
      expect(navegar).toHaveBeenCalledWith(['/billetera/tarjetas/t-credito/recargar'], {
        queryParams: { volver: '/pago?origen=carrito' },
      });
    });

    it('elegir otra tarjeta quita el aviso', async () => {
      pagarCarrito.mockRejectedValue(error(409, 'SALDO_INSUFICIENTE', 'Tu saldo no alcanza.'));
      await abrir('/pago?origen=carrito', prepararCarrito);
      botonPagar().click();
      await asentar();
      expect(aviso('.pago__error')).not.toBeNull();
      radios()[1].click();
      await asentar();
      expect(aviso('.pago__error')).toBeNull();
    });
  });

  describe('C4.7: el precio cambió (HU17-V12)', () => {
    const nueva: ContinuacionCarrito = {
      vuelos: [
        COT_CARRITO.vuelos[0],
        vuelo(1055, 'Medellín', 'Bogotá', { precioTiquete: '170000', subtotal: '340000' }),
      ],
      total: '670000',
    };

    beforeEach(async () => {
      pagarCarrito.mockRejectedValueOnce(error(409, 'PRECIO_CAMBIADO', 'El precio cambió.'));
      continuar.mockResolvedValue(nueva);
      await abrir('/pago?origen=carrito', prepararCarrito);
      botonPagar().click();
      await asentar();
    });

    it('recotiza y muestra el total anterior tachado, el nuevo y la diferencia', () => {
      expect(continuar).toHaveBeenCalledWith(['item-1056', 'item-1055']);
      const c = texto(el().querySelector('.pago__cambio')!);
      expect(c).toContain('El precio cambió.');
      expect(c).toContain('El precio por tiquete del vuelo 1055 pasó de $ 153.000 a $ 170.000.');
      expect(c).toContain('No se cobró nada.');
      expect(c).toContain('Total anterior$ 636.000');
      expect(c).toContain('Nuevo total$ 670.000');
      expect(c).toContain('Diferencia+ $ 34.000');
      expect(el().querySelector('.cambio__tachado')).not.toBeNull();
      const linea = el().querySelectorAll('.linea')[1];
      expect(texto(linea)).toContain('$ 153.000 $ 170.000');
      expect(linea.querySelector('s')).not.toBeNull();
    });

    it('el botón pasa a «Pagar $ nuevo total» y envía los precios nuevos', async () => {
      expect(texto(botonPagar())).toContain('Pagar $ 670.000');
      pagarCarrito.mockResolvedValue({
        compras: [{ id: 'r1' }],
        total: '670000',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      });
      botonPagar().click();
      await asentar();
      const items = pagarCarrito.mock.calls[1][0].items;
      expect(items.map((i: { precioTiquete: string }) => i.precioTiquete)).toEqual([
        '165000',
        '170000',
      ]);
    });

    it('conserva los viajeros del carrito', () => {
      expect(servicio().itemsDelCarrito()[0].viajeros).toHaveLength(2);
    });
  });

  it('el precio de la compra directa cambió: recotiza con la ruta de la 017', async () => {
    pagarDirecto.mockRejectedValue(error(409, 'PRECIO_CAMBIADO', 'El precio cambió.'));
    cotizar.mockResolvedValue({
      vuelos: [vuelo(1001, 'Pereira', 'Bogotá', { precioTiquete: '200000', subtotal: '400000' })],
      total: '400000',
    });
    await abrir('/pago?ida=1001&claseIda=ECONOMICA&pasajeros=2&volver=%2Fvuelos', () =>
      servicio().iniciarDirecto(
        { pasajeros: 2, vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }], volver: '/vuelos' },
        COT_DIRECTO,
        [viajero(1), viajero(2)],
      ),
    );
    botonPagar().click();
    await asentar();
    expect(cotizar).toHaveBeenCalledWith({
      pasajeros: 2,
      vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
    });
    const c = texto(el().querySelector('.pago__cambio')!);
    expect(c).toContain('pasó de $ 210.000 a $ 200.000');
    expect(c).toContain('Diferencia− $ 20.000');
    expect(texto(botonPagar())).toContain('Pagar $ 400.000');
  });

  describe('C4.6: otros errores dicen «No se cobró nada.» (HU17-V13)', () => {
    it.each([
      ['CUPO_INSUFICIENTE', 'El vuelo 1055 ya no tiene 2 cupos en clase Económica.'],
      ['VUELO_NO_DISPONIBLE', 'El vuelo 1056 ya no está a la venta.'],
      [
        'LIMITE_TIQUETES',
        'Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes comprados en el vuelo 1056.',
      ],
      ['ITEM_NO_DISPONIBLE', 'Uno de los vuelos ya no está en tu carrito.'],
      ['RESERVA_VENCIDA', 'La reserva R000123 ya venció.'],
      ['TARJETA_VENCIDA', 'La tarjeta •••• 4417 está vencida. Elige otra tarjeta.'],
      ['MENOR_DE_EDAD', 'Debes ser mayor de edad para pagar.'],
    ])('%s: el mensaje del servidor y «No se cobró nada.»', async (codigo, mensaje) => {
      pagarCarrito.mockRejectedValue(error(409, codigo, mensaje));
      await abrir('/pago?origen=carrito', prepararCarrito);
      botonPagar().click();
      await asentar();
      const e = el().querySelector('.pago__error')!;
      expect(texto(e)).toContain(mensaje);
      expect(texto(e)).toContain('No se cobró nada.');
      expect(e.getAttribute('role')).toBe('alert');
      expect(texto(e)).not.toContain('Recargar esta tarjeta');
      // Nada cambió: los datos del recorrido siguen en memoria y «Pagar» vuelve a estar disponible.
      expect(servicio().datos()?.origen).toBe('CARRITO');
      expect(botonPagar().disabled).toBe(false);
    });

    it('un documento con tiquete activo (J4) arma el mensaje con los datos del cliente', async () => {
      pagarCarrito.mockRejectedValue(
        error(409, 'REGLAS_VIAJEROS', 'Un viajero ya tiene tiquete.', [
          { campo: 'items.0.viajeros.1.documento', mensaje: 'Ya tiene un tiquete.' },
        ]),
      );
      await abrir('/pago?origen=carrito', prepararCarrito);
      botonPagar().click();
      await asentar();
      expect(texto(el().querySelector('.pago__error')!)).toContain(
        'El documento C.C. 1088254770 (Julián Restrepo Gil) ya tiene un tiquete en el vuelo 1056. No se cobró nada.',
      );
    });

    it('sin conexión muestra el mensaje y deja reintentar', async () => {
      pagarCarrito.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      await abrir('/pago?origen=carrito', prepararCarrito);
      botonPagar().click();
      await asentar();
      expect(texto(el().querySelector('.pago__error')!)).toContain(
        'No hay conexión con el servidor.',
      );
      expect(botonPagar().disabled).toBe(false);
    });

    it('una tarjeta que ya no existe (404) recarga la lista de tarjetas', async () => {
      pagarCarrito.mockRejectedValue(error(404, 'NO_ENCONTRADO', 'No encontramos esa tarjeta.'));
      await abrir('/pago?origen=carrito', prepararCarrito);
      consultar.mockClear();
      consultar.mockResolvedValue({ menorDeEdad: false, tarjetas: [TARJETAS[1]] });
      botonPagar().click();
      await asentar();
      expect(consultar).toHaveBeenCalledTimes(1);
      expect(radios().map((r) => r.checked)).toEqual([true]);
      expect(texto(el().querySelector('.pago__error')!)).toContain('No se cobró nada.');
    });
  });

  it('el menor de edad ve el aviso y no puede pagar', async () => {
    consultar.mockResolvedValue({ menorDeEdad: true, tarjetas: [] });
    prepararCarrito();
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/pago?origen=carrito');
    await asentar();
    expect(texto()).toContain(
      'No puedes pagar con esta cuenta. Para pagar debes ser mayor de edad.',
    );
    expect(botonPagar().disabled).toBe(true);
  });

  it('si no se pueden cargar las tarjetas muestra el error con «Volver»', async () => {
    consultar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    prepararCarrito();
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/pago?origen=carrito');
    await asentar();
    expect(texto(el().querySelector('.carga-error')!)).toContain(
      'No hay conexión con el servidor.',
    );
    expect(texto(el().querySelector('.carga-error')!)).toContain('Volver al carrito');
  });
});
