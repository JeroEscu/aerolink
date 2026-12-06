import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { CarritoApiService } from '../../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../../core/carrito/contador-carrito.service';
import { ContinuacionCarrito, VueloContinuacion } from '../../../core/modelos/carrito';
import { ViajeroEntrada } from '../../../core/modelos/reserva';
import { PagoEnCursoService } from '../../pago/pago-en-curso.service';
import { RecorridoCarritoService } from '../recorrido-carrito.service';
import { ConfirmarCarrito } from './confirmar-carrito';

const hora = (h: string, ciudad: string) => ({
  instante: '2026-11-21T12:00:00.000Z',
  fecha: '23/11/2026',
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function vuelo(
  codigo: number,
  idItem: string,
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
    // 14:41 UTC = 09:41 en Colombia
    vencimientoEstimado: '2026-11-24T14:41:00.000Z',
    idItem,
    pasajeros: 2,
    ...parcial,
  };
}

const COT: ContinuacionCarrito = {
  vuelos: [
    vuelo(1056, 'i1', 'Bogotá', 'Medellín'),
    vuelo(1055, 'i2', 'Medellín', 'Bogotá', {
      precioTiquete: '153000',
      porcentajeDescuento: 10,
      subtotal: '306000',
    }),
  ],
  total: '636000',
};

const viajero = (n: number): ViajeroEntrada => ({
  tipoDocumento: n === 1 ? 'CEDULA_CIUDADANIA' : 'PASAPORTE',
  documento: n === 1 ? '1088254763' : 'PE084512',
  nombres: n === 1 ? 'Camila' : 'Julián David',
  apellidos: 'Restrepo Gil',
  fechaNacimiento: '1990-05-04',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'camila@example.test',
  nombreContacto: 'Julián Restrepo',
  telefonoContacto: '3109876543',
});

const error = (estado: number, codigo: string, mensaje: string, errores?: unknown) =>
  new HttpErrorResponse({ status: estado, error: { codigo, mensaje, errores } });

@Component({ template: '' })
class Vacia {}

describe('ConfirmarCarrito (HU-17, C3)', () => {
  const reservar = vi.fn();
  const continuar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const recorrido = () => TestBed.inject(RecorridoCarritoService);
  const botonReservar = () => el().querySelector<HTMLButtonElement>('.opcion__accion');
  const botonPagar = () => el().querySelector<HTMLButtonElement>('.pago__accion');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(listo = true): Promise<void> {
    if (listo) {
      recorrido().iniciar(COT);
      recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
      recorrido().guardarViajeros('i2', [viajero(1), viajero(2)]);
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/carrito/confirmar');
    await asentar();
  }

  beforeEach(() => {
    reservar.mockReset();
    continuar.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'carrito', component: Vacia },
          { path: 'carrito/viajeros', component: Vacia },
          { path: 'carrito/confirmar', component: ConfirmarCarrito },
          { path: 'reservar/confirmada', component: Vacia },
          { path: 'pago', component: Vacia },
        ]),
        { provide: CarritoApiService, useValue: { reservar, continuar, cantidad: vi.fn() } },
      ],
    });
  });

  it('C3.4: título, una tarjeta por vuelo con «Vuelo k de n», clase, plazo y subtotal', async () => {
    await abrir();
    expect(texto(el().querySelector('h1')!)).toBe('Revisa y confirma tus vuelos');
    const tarjetas = Array.from(el().querySelectorAll('.vuelo'));
    expect(tarjetas.length).toBe(2);
    expect(texto(tarjetas[0])).toContain('Vuelo 1 de 2');
    expect(texto(tarjetas[0])).toContain('Vuelo 1056');
    expect(texto(tarjetas[0])).toContain('Económica');
    expect(texto(tarjetas[0])).toContain('Bogotá → Medellín');
    expect(texto(tarjetas[0])).toContain('Si reservas, pagas antes del 24/11/2026 a las 09:41');
    expect(texto(tarjetas[0])).toContain('2 pasajeros × $165.000');
    expect(texto(tarjetas[0])).toContain('$330.000');
    expect(texto(tarjetas[1])).toContain('Vuelo 2 de 2');
    expect(texto(tarjetas[1])).toContain('con 10 % de descuento');
    expect(texto(tarjetas[1])).toContain('$306.000');
  });

  it('C3.4: lista los viajeros de cada vuelo, «Editar viajeros» y el total', async () => {
    await abrir();
    const t = texto(el().querySelector('.confirmar__contenido')!);
    expect(t).toContain('Vuelo 1056 · Bogotá → Medellín');
    expect(t).toContain('Camila Restrepo Gil');
    expect(t).toContain('Cédula de ciudadanía · 1088254763');
    expect(t).toContain('Julián David Restrepo Gil');
    expect(t).toContain('Pasaporte · PE084512');
    expect(el().querySelectorAll('.viajero').length).toBe(4);
    expect(t).toContain('Editar viajeros');
    expect(texto(el().querySelector('.total')!)).toContain('Total a pagar$636.000');
    expect(el().querySelector('.total__ayuda')).toBeNull();
    expect(getComputedStyle(el().querySelector('.total__fila')!).alignItems).toBe('center');
  });

  it('muestra las dos opciones, «Confirmar la reserva» (secundario) y «Completar el pago» (relleno)', async () => {
    await abrir();
    const opciones = Array.from(el().querySelectorAll('.opcion'));
    expect(opciones.length).toBe(2);
    expect(texto(opciones[0])).toContain('Reservar ahora, pagar después');
    expect(texto(opciones[1])).toContain('Pagar ahora');
    expect(texto(botonReservar()!)).toContain('Confirmar la reserva');
    expect(botonReservar()!.classList).toContain('mat-mdc-outlined-button');
    expect(texto(botonPagar()!)).toContain('Completar el pago');
    expect(botonPagar()!.classList).toContain('mat-mdc-unelevated-button');
    expect(texto()).not.toMatch(/retien|retene|retuv/i);
  });

  it('C3.7: sin viajeros en memoria (recarga) vuelve al carrito', async () => {
    await abrir(false);
    expect(TestBed.inject(Router).url).toBe('/carrito');
  });

  it('con viajeros solo de algunos vuelos también vuelve al carrito', async () => {
    recorrido().iniciar(COT);
    recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
    await abrir(false);
    expect(TestBed.inject(Router).url).toBe('/carrito');
  });

  it('«Editar viajeros» vuelve al vuelo 1 sin perder los datos', async () => {
    await abrir();
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Editar viajeros'))!
      .click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/carrito/viajeros?paso=1');
    expect(recorrido().viajerosDe('i1')).toHaveLength(2);
  });

  describe('«Confirmar la reserva»', () => {
    it('C3.5: envía los ítems con su precio y viajeros, limpia, refresca el contador y navega sin dejar historial', async () => {
      reservar.mockResolvedValue({ reservas: [{ id: 'r1' }, { id: 'r2' }] });
      await abrir();
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
      const refrescar = vi.spyOn(TestBed.inject(ContadorCarritoService), 'refrescar');
      botonReservar()!.click();
      await asentar();
      expect(reservar).toHaveBeenCalledWith({
        items: [
          { id: 'i1', precioTiquete: '165000', viajeros: [viajero(1), viajero(2)] },
          { id: 'i2', precioTiquete: '153000', viajeros: [viajero(1), viajero(2)] },
        ],
      });
      expect(recorrido().cotizacion()).toBeNull();
      expect(refrescar).toHaveBeenCalled();
      expect(navegar).toHaveBeenCalledWith(['/reservar/confirmada'], {
        queryParams: { ids: 'r1,r2' },
        replaceUrl: true,
      });
    });

    it('mientras confirma queda deshabilitado, con «aria-busy», y no se envía dos veces', async () => {
      let resolver!: (v: unknown) => void;
      reservar.mockReturnValue(new Promise((r) => (resolver = r)));
      await abrir();
      botonReservar()!.click();
      await asentar();
      expect(botonReservar()!.disabled).toBe(true);
      expect(botonReservar()!.getAttribute('aria-busy')).toBe('true');
      expect(texto(botonReservar()!)).toContain('Confirmando…');
      botonReservar()!.click();
      expect(reservar).toHaveBeenCalledTimes(1);
      resolver({ reservas: [{ id: 'r1' }] });
      await asentar();
    });

    describe('C3.6: el precio cambió', () => {
      const nueva: ContinuacionCarrito = {
        vuelos: [
          COT.vuelos[0],
          vuelo(1055, 'i2', 'Medellín', 'Bogotá', {
            precioTiquete: '170000',
            subtotal: '340000',
          }),
        ],
        total: '670000',
      };

      beforeEach(async () => {
        reservar.mockRejectedValue(
          error(409, 'PRECIO_CAMBIADO', 'El precio del vuelo 1055 cambió.'),
        );
        continuar.mockResolvedValue(nueva);
        await abrir();
        botonReservar()!.click();
        await asentar();
      });

      it('recotiza con los ítems y muestra el total anterior y el nuevo', () => {
        expect(continuar).toHaveBeenCalledWith(['i1', 'i2']);
        const aviso = texto(el().querySelector('app-aviso.confirmar__aviso')!);
        expect(aviso).toContain('El precio cambió.');
        expect(aviso).toContain('No se creó ninguna reserva ni se guardó ningún cupo.');
        expect(aviso).toContain('Vuelo 1055: antes $153.000, ahora $170.000 por tiquete.');
        expect(aviso).toContain('Total anterior $636.000 · Total nuevo $670.000');
        expect(recorrido().cotizacion()).toEqual(nueva);
        // Los viajeros se conservan.
        expect(recorrido().viajerosDe('i1')).toHaveLength(2);
      });

      it('el botón pasa a «Confirmar por $nuevo» y envía los precios nuevos', async () => {
        expect(texto(botonReservar()!)).toContain('Confirmar por $670.000');
        reservar.mockResolvedValue({ reservas: [{ id: 'r1' }, { id: 'r2' }] });
        botonReservar()!.click();
        await asentar();
        const items = reservar.mock.calls[1][0].items;
        expect(items.map((i: { precioTiquete: string }) => i.precioTiquete)).toEqual([
          '165000',
          '170000',
        ]);
      });
    });

    it('si al recotizar da otro error, lo muestra como cualquier otro', async () => {
      reservar.mockRejectedValue(error(409, 'PRECIO_CAMBIADO', 'El precio cambió.'));
      continuar.mockRejectedValue(
        error(409, 'ITEM_NO_DISPONIBLE', 'Uno de los vuelos ya no está en tu carrito.'),
      );
      await abrir();
      botonReservar()!.click();
      await asentar();
      expect(texto(el().querySelector('app-aviso.confirmar__aviso')!)).toContain(
        'Uno de los vuelos ya no está en tu carrito. No se creó ninguna reserva ni se guardó ningún cupo.',
      );
    });

    it('C3.6: otros errores (cupos, venta cerrada, límite) dicen que no se creó nada', async () => {
      reservar.mockRejectedValue(
        error(409, 'CUPO_INSUFICIENTE', 'El vuelo 1055 ya no tiene 2 cupos en clase Económica.'),
      );
      await abrir();
      botonReservar()!.click();
      await asentar();
      const aviso = el().querySelector('app-aviso.confirmar__aviso')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(texto(aviso)).toContain('No se pudo confirmar la reserva.');
      expect(texto(aviso)).toContain('El vuelo 1055 ya no tiene 2 cupos en clase Económica.');
      expect(texto(aviso)).toContain('No se creó ninguna reserva ni se guardó ningún cupo.');
      expect(botonReservar()!.disabled).toBe(false);
      expect(recorrido().cotizacion()).not.toBeNull();
    });

    it('sin conexión muestra el mensaje y deja reintentar', async () => {
      reservar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      await abrir();
      botonReservar()!.click();
      await asentar();
      expect(texto()).toContain('No hay conexión con el servidor.');
      expect(botonReservar()!.disabled).toBe(false);
    });

    it('REGLAS_VIAJEROS vuelve al vuelo señalado con el error en su campo', async () => {
      reservar.mockRejectedValue(
        error(409, 'REGLAS_VIAJEROS', 'Un viajero ya tiene tiquete.', [
          {
            campo: 'items.1.viajeros.0.documento',
            mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
          },
        ]),
      );
      await abrir();
      botonReservar()!.click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/carrito/viajeros?paso=2');
      expect(recorrido().erroresPendientes()).toEqual([
        {
          idItem: 'i2',
          campo: 'viajeros.0.documento',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ]);
    });

    it('un error de viajeros sin campo conocido se muestra en el aviso', async () => {
      reservar.mockRejectedValue(
        error(400, 'REGLAS_VIAJEROS', 'Debe haber al menos un viajero adulto.'),
      );
      await abrir();
      botonReservar()!.click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/carrito/confirmar');
      expect(texto()).toContain('Debe haber al menos un viajero adulto.');
    });
  });

  describe('«Completar el pago»', () => {
    it('guarda el pago del carrito con la cotización y los viajeros y navega a /pago?origen=carrito', async () => {
      await abrir();
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      botonPagar()!.click();
      const datos = TestBed.inject(PagoEnCursoService).datos();
      expect(datos?.origen).toBe('CARRITO');
      expect(datos?.origen === 'CARRITO' && datos.cotizacion).toEqual(COT);
      expect(TestBed.inject(PagoEnCursoService).itemsDelCarrito()).toEqual([
        { id: 'i1', precioTiquete: '165000', viajeros: [viajero(1), viajero(2)] },
        { id: 'i2', precioTiquete: '153000', viajeros: [viajero(1), viajero(2)] },
      ]);
      expect(navegar).toHaveBeenCalledWith(['/pago'], { queryParams: { origen: 'carrito' } });
      expect(reservar).not.toHaveBeenCalled();
    });
  });
});
