import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { CarritoApiService } from '../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { Carrito as CarritoDatos, ItemCarrito } from '../../core/modelos/carrito';
import { Carrito, subtotalDeItem } from './carrito';
import { itemCarrito, itemConPromocion, itemUnPasajero } from './carrito-prueba';
import { RecorridoCarritoService } from './recorrido-carrito.service';

@Component({ template: '' })
class Vacia {}

const marcaCupos = {
  motivo: 'CUPO_INSUFICIENTE' as const,
  mensaje:
    'No hay cupos suficientes. En Económica solo quedan 2 cupos y pides 3. Baja los pasajeros o cambia de clase para poder seleccionarlo.',
};

const error = (estado: number, codigo: string, mensaje: string) =>
  new HttpErrorResponse({ status: estado, error: { codigo, mensaje } });

describe('Carrito (HU-17, C2)', () => {
  const revisar = vi.fn();
  const cambiar = vi.fn();
  const quitar = vi.fn();
  const vaciar = vi.fn();
  const continuar = vi.fn();
  const consultar = vi.fn();
  const abrirDialogo = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const botonConTexto = (t: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(t),
    );
  const casillas = () =>
    Array.from(el().querySelectorAll<HTMLInputElement>('app-item-carrito input[type="checkbox"]'));
  const continuarBtn = () => el().querySelector<HTMLButtonElement>('.carrito__continuar')!;
  /** «Continuar» usa `disabledInteractive`: sigue enfocable y se anuncia con `aria-disabled`. */
  const inactivo = (b: HTMLButtonElement) =>
    b.disabled || b.getAttribute('aria-disabled') === 'true';
  const panel = () => texto(el().querySelector('app-panel-tu-viaje')!);

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(
    items: ItemCarrito[],
    parcial: Partial<CarritoDatos> = {},
    menor = false,
  ): Promise<void> {
    revisar.mockResolvedValue({ items, retirados: [], ...parcial });
    consultar.mockResolvedValue({ menorDeEdad: menor, tarjetas: [] });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/carrito');
    await asentar();
  }

  beforeEach(() => {
    for (const f of [revisar, cambiar, quitar, vaciar, continuar, consultar, abrirDialogo]) {
      f.mockReset();
    }
    abrirDialogo.mockReturnValue({ afterClosed: () => of(true) });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'carrito', component: Carrito },
          { path: 'carrito/viajeros', component: Vacia },
        ]),
        { provide: CarritoApiService, useValue: { revisar, cambiar, quitar, vaciar, continuar } },
        { provide: BilleteraApiService, useValue: { consultar } },
        { provide: MatDialog, useValue: { open: abrirDialogo } },
      ],
    });
  });

  it('subtotalDeItem multiplica el precio de la clase por los pasajeros', () => {
    expect(subtotalDeItem(itemConPromocion({ pasajeros: 3 }))).toBe('459000');
    expect(subtotalDeItem(itemConPromocion({ clase: 'PRIMERA', pasajeros: 2 }))).toBe('639000');
  });

  describe('C2.1: tres ítems válidos', () => {
    beforeEach(() => abrir([itemCarrito(), itemConPromocion(), itemUnPasajero()]));

    it('muestra el aviso (con «guardan», P2), «Tus vuelos (3)» y «Vaciar carrito»', () => {
      expect(el().querySelector('h1')?.textContent).toBe('Carrito');
      expect(texto()).toContain(
        'Los vuelos del carrito no guardan cupos ni congelan el precio. Al continuar revisamos de nuevo la disponibilidad y los precios.',
      );
      expect(texto()).not.toMatch(/retien|retene|retuv/i);
      expect(texto()).not.toContain('Quitamos');
      expect(texto()).toContain('Tus vuelos (3)');
      expect(botonConTexto('Vaciar carrito')).toBeTruthy();
    });

    it('cada ítem viene marcado y «Tu selección» suma todos', () => {
      expect(el().querySelectorAll('app-item-carrito').length).toBe(3);
      expect(casillas().every((c) => c.checked)).toBe(true);
      expect(panel()).toContain('Tu selección');
      expect(panel()).toContain('3 vuelos · 5 tiquetes');
      expect(panel()).toContain('Vuelo 1056');
      expect(panel()).toContain('Total$ 846.000');
      expect(inactivo(continuarBtn())).toBe(false);
      expect(texto(continuarBtn())).toContain('Continuar');
      expect(panel()).toContain('Elige los vuelos que quieres comprar o reservar ahora.');
    });

    it('fija el contador del menú con la cantidad de ítems', () => {
      expect(TestBed.inject(ContadorCarritoService).cantidad()).toBe(3);
    });
  });

  describe('C2.2: selección', () => {
    beforeEach(() => abrir([itemCarrito(), itemConPromocion(), itemUnPasajero()]));

    it('desmarcar un ítem resta su subtotal; sin ninguno, «Continuar» se deshabilita', async () => {
      casillas()[0].click();
      await asentar();
      expect(panel()).toContain('2 vuelos · 3 tiquetes');
      expect(panel()).toContain('Total$ 516.000');
      expect(panel()).not.toContain('Vuelo 1056');
      casillas()[1].click();
      casillas()[2].click();
      await asentar();
      expect(panel()).toContain('0 vuelos · 0 tiquetes');
      expect(panel()).toContain('Total$ 0');
      expect(inactivo(continuarBtn())).toBe(true);
    });

    it('al recargar vuelven todos marcados', async () => {
      casillas()[0].click();
      await asentar();
      // Recargar la página vuelve a pedir el carrito sin recordar la selección.
      const pantalla = await harness.navigateByUrl('/carrito', Carrito);
      await (pantalla as unknown as { cargar: (c: boolean) => Promise<void> }).cargar(false);
      await asentar();
      expect(casillas().every((c) => c.checked)).toBe(true);
    });
  });

  describe('C2.3: vuelos retirados', () => {
    it('muestra el aviso con una línea por vuelo y el de información', async () => {
      await abrir([itemUnPasajero()], {
        retirados: [
          {
            codigoVuelo: 1014,
            origen: 'Cali',
            destino: 'Cartagena',
            motivo: 'CANCELADO',
            mensaje: 'Vuelo 1014 (Cali → Cartagena): fue cancelado.',
          },
          {
            codigoVuelo: 1003,
            origen: 'Bogotá',
            destino: 'Cali',
            motivo: 'REALIZADO',
            mensaje: 'Vuelo 1003 (Bogotá → Cali): ya salió.',
          },
        ],
      });
      const aviso = el().querySelector('app-aviso.carrito__aviso')!;
      expect(texto(aviso)).toContain('Quitamos 2 vuelos de tu carrito.');
      expect(texto(aviso)).toContain('Vuelo 1014 (Cali → Cartagena): fue cancelado.');
      expect(texto(aviso)).toContain('Vuelo 1003 (Bogotá → Cali): ya salió.');
    });

    it('con un solo vuelo retirado dice «1 vuelo»', async () => {
      await abrir([itemUnPasajero()], {
        retirados: [
          {
            codigoVuelo: 1003,
            origen: 'Bogotá',
            destino: 'Cali',
            motivo: 'VENTA_CERRADA',
            mensaje: 'Vuelo 1003 (Bogotá → Cali): cerró la venta.',
          },
        ],
      });
      expect(texto()).toContain('Quitamos 1 vuelo de tu carrito.');
    });
  });

  describe('C2.4: ítems marcados por el servidor', () => {
    beforeEach(() =>
      abrir([
        itemUnPasajero(),
        itemCarrito({ pasajeros: 3, subtotal: '495000', marca: marcaCupos }),
        itemConPromocion({
          marca: {
            motivo: 'LIMITE_TIQUETES',
            mensaje:
              'Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes en este vuelo y el máximo es de 5. Con 2 pasajeros más superas el límite; baja a 1 para poder seleccionarlo.',
          },
        }),
      ]),
    );

    it('quedan sin casilla y con su motivo; los demás se pueden seleccionar', () => {
      expect(casillas().map((c) => c.checked)).toEqual([true, false, false]);
      expect(casillas().map((c) => c.disabled)).toEqual([false, true, true]);
      const avisos = Array.from(el().querySelectorAll('app-item-carrito app-aviso')).map((a) =>
        texto(a),
      );
      expect(avisos[0]).toContain('No hay cupos suficientes.');
      expect(avisos[1]).toContain('Superas el límite de 5 tiquetes.');
      expect(panel()).toContain('1 vuelo · 1 tiquete');
      expect(panel()).toContain('Total$ 210.000');
      expect(inactivo(continuarBtn())).toBe(false);
    });
  });

  describe('C2.5: cambiar la clase o los pasajeros', () => {
    it('la vista cambia al instante, se envía el PATCH y la respuesta reemplaza el ítem', async () => {
      await abrir([itemConPromocion(), itemUnPasajero()]);
      let resolver!: (i: ItemCarrito) => void;
      cambiar.mockReturnValue(new Promise<ItemCarrito>((r) => (resolver = r)));
      el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
      await asentar();
      expect(cambiar).toHaveBeenCalledWith(itemConPromocion().id, { pasajeros: 3 });
      // Antes de la respuesta ya se ve el subtotal nuevo y el total de «Tu selección».
      expect(panel()).toContain('Total$ 669.000');
      resolver(itemConPromocion({ pasajeros: 3, subtotal: '459000' }));
      await asentar();
      expect(panel()).toContain('Total$ 669.000');
    });

    it('al pasar a Primera usa el precio de esa clase', async () => {
      await abrir([itemConPromocion()]);
      cambiar.mockResolvedValue(itemConPromocion({ clase: 'PRIMERA', subtotal: '639000' }));
      el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
      await asentar();
      expect(cambiar).toHaveBeenCalledWith(itemConPromocion().id, { clase: 'PRIMERA' });
      expect(panel()).toContain('Total$ 639.000');
    });

    it('un ítem marcado que pasa a alcanzar vuelve a ser seleccionable', async () => {
      await abrir([itemCarrito({ pasajeros: 3, subtotal: '495000', marca: marcaCupos })]);
      expect(casillas()[0].disabled).toBe(true);
      cambiar.mockResolvedValue(itemCarrito({ pasajeros: 2, subtotal: '330000', marca: null }));
      el().querySelector<HTMLButtonElement>('button[aria-label="Quitar un pasajero"]')!.click();
      await asentar();
      expect(casillas()[0].disabled).toBe(false);
      expect(casillas()[0].checked).toBe(true);
      expect(panel()).toContain('Total$ 330.000');
    });

    it('un ítem que pasa a marcado sale de la selección', async () => {
      await abrir([itemCarrito()]);
      cambiar.mockResolvedValue(
        itemCarrito({ pasajeros: 3, subtotal: '495000', marca: marcaCupos }),
      );
      el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
      await asentar();
      expect(casillas()[0].checked).toBe(false);
      expect(inactivo(continuarBtn())).toBe(true);
    });

    it('si el PATCH falla muestra el mensaje del servidor y recarga el carrito', async () => {
      await abrir([itemCarrito()]);
      cambiar.mockRejectedValue(
        error(409, 'VUELO_NO_DISPONIBLE', 'El vuelo 1056 ya no está a la venta.'),
      );
      revisar.mockResolvedValue({
        items: [],
        retirados: [
          {
            codigoVuelo: 1056,
            origen: 'Bogotá',
            destino: 'Medellín',
            motivo: 'VENTA_CERRADA',
            mensaje: 'Vuelo 1056 (Bogotá → Medellín): cerró la venta.',
          },
        ],
      });
      el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
      await asentar();
      expect(texto()).toContain('El vuelo 1056 ya no está a la venta.');
      expect(texto()).toContain('Quitamos 1 vuelo de tu carrito.');
      expect(el().querySelectorAll('app-item-carrito').length).toBe(0);
    });
  });

  describe('C2.6: quitar y vaciar', () => {
    beforeEach(() => abrir([itemCarrito(), itemConPromocion()]));

    it('«Quitar» abre el diálogo con el resumen y, al confirmar, borra y recarga', async () => {
      quitar.mockResolvedValue(undefined);
      revisar.mockResolvedValue({ items: [itemConPromocion()], retirados: [] });
      el()
        .querySelector<HTMLButtonElement>('button[aria-label="Quitar el vuelo 1056 del carrito"]')!
        .click();
      await asentar();
      const datos = abrirDialogo.mock.calls[0][1].data;
      expect(datos.titulo).toBe('¿Quitar este vuelo del carrito?');
      expect(datos.mensaje).toContain('Vuelo 1056 · Bogotá → Medellín');
      expect(datos.mensaje).toContain('Podrás volver a agregarlo desde la búsqueda.');
      expect(datos.accion).toBe('Quitar');
      expect(datos.destructiva).toBe(true);
      expect(quitar).toHaveBeenCalledWith(itemCarrito().id);
      expect(el().querySelectorAll('app-item-carrito').length).toBe(1);
      expect(TestBed.inject(ContadorCarritoService).cantidad()).toBe(1);
    });

    it('cancelar el diálogo no cambia nada', async () => {
      abrirDialogo.mockReturnValue({ afterClosed: () => of(false) });
      el()
        .querySelector<HTMLButtonElement>('button[aria-label="Quitar el vuelo 1056 del carrito"]')!
        .click();
      await asentar();
      expect(quitar).not.toHaveBeenCalled();
      expect(el().querySelectorAll('app-item-carrito').length).toBe(2);
    });

    it('«Vaciar carrito» confirma con el texto de HU17-V5B (con «guardados») y deja el vacío', async () => {
      vaciar.mockResolvedValue(undefined);
      revisar.mockResolvedValue({ items: [], retirados: [] });
      botonConTexto('Vaciar carrito')!.click();
      await asentar();
      const datos = abrirDialogo.mock.calls[0][1].data;
      expect(datos.titulo).toBe('¿Vaciar el carrito?');
      expect(datos.mensaje).toBe(
        'Se quitarán los 2 vuelos del carrito. No se cobra nada: ningún vuelo del carrito tiene cupos guardados.',
      );
      expect(vaciar).toHaveBeenCalled();
      expect(texto()).toContain('Tu carrito está vacío');
      expect(TestBed.inject(ContadorCarritoService).cantidad()).toBe(0);
    });

    it('si el servidor responde 404 al quitar, muestra su mensaje y recarga', async () => {
      quitar.mockRejectedValue(
        error(404, 'NO_ENCONTRADO', 'No encontramos ese vuelo en tu carrito.'),
      );
      revisar.mockResolvedValue({ items: [itemConPromocion()], retirados: [] });
      el()
        .querySelector<HTMLButtonElement>('button[aria-label="Quitar el vuelo 1056 del carrito"]')!
        .click();
      await asentar();
      expect(texto()).toContain('No encontramos ese vuelo en tu carrito.');
      expect(el().querySelectorAll('app-item-carrito').length).toBe(1);
    });

    it('quitar conserva desmarcado el ítem que el cliente había desmarcado', async () => {
      casillas()[1].click();
      await asentar();
      quitar.mockResolvedValue(undefined);
      revisar.mockResolvedValue({
        items: [itemConPromocion(), itemUnPasajero()],
        retirados: [],
      });
      el()
        .querySelector<HTMLButtonElement>('button[aria-label="Quitar el vuelo 1056 del carrito"]')!
        .click();
      await asentar();
      // 1055 sigue desmarcado y 1001 (nuevo en la lista) viene marcado.
      expect(casillas().map((c) => c.checked)).toEqual([false, true]);
    });
  });

  describe('vacío y errores de carga', () => {
    it('C2.6: el carrito vacío muestra el mensaje con «Buscar vuelos» y sin contador', async () => {
      await abrir([]);
      expect(texto()).toContain('Tu carrito está vacío');
      expect(texto()).toContain(
        'Agrega vuelos desde el resumen del viaje para comprarlos o reservarlos más tarde.',
      );
      const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
        a.textContent?.includes('Buscar vuelos'),
      );
      expect(enlace?.getAttribute('href')).toBe('/vuelos');
      expect(texto()).not.toContain('Tu selección');
      expect(TestBed.inject(ContadorCarritoService).cantidad()).toBe(0);
    });

    it('si no se pudo cargar muestra el error y permite reintentar', async () => {
      revisar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      consultar.mockResolvedValue({ menorDeEdad: false, tarjetas: [] });
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/carrito');
      await asentar();
      expect(texto()).toContain('No hay conexión con el servidor.');
      expect(texto()).not.toContain('Tu carrito está vacío');
      revisar.mockResolvedValue({ items: [itemUnPasajero()], retirados: [] });
      botonConTexto('Reintentar')!.click();
      await asentar();
      expect(el().querySelectorAll('app-item-carrito').length).toBe(1);
    });
  });

  describe('C2.7: «Continuar»', () => {
    const continuacion = { vuelos: [], total: '846000' };

    it('envía los ids seleccionados, guarda el recorrido y abre el vuelo 1 de n', async () => {
      await abrir([itemCarrito(), itemConPromocion(), itemUnPasajero()]);
      continuar.mockResolvedValue(continuacion);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
      casillas()[1].click();
      await asentar();
      continuarBtn().click();
      await asentar();
      expect(continuar).toHaveBeenCalledWith([itemCarrito().id, itemUnPasajero().id]);
      expect(TestBed.inject(RecorridoCarritoService).cotizacion()).toEqual(continuacion);
      expect(navegar).toHaveBeenCalledWith(['/carrito/viajeros'], { queryParams: { paso: 1 } });
    });

    it('si el servidor rechaza, el error sale sobre «Tu selección» y se recarga el carrito', async () => {
      await abrir([itemCarrito(), itemUnPasajero()]);
      continuar.mockRejectedValue(
        error(409, 'CUPO_INSUFICIENTE', 'El vuelo 1056 ya no tiene 2 cupos en clase Económica.'),
      );
      revisar.mockResolvedValue({
        items: [itemCarrito({ marca: marcaCupos }), itemUnPasajero()],
        retirados: [],
      });
      continuarBtn().click();
      await asentar();
      const lateral = texto(el().querySelector('.carrito__lateral')!);
      expect(lateral).toContain('El vuelo 1056 ya no tiene 2 cupos en clase Económica.');
      expect(el().querySelector('.carrito__error')?.getAttribute('role')).toBe('alert');
      expect(casillas().map((c) => c.checked)).toEqual([false, true]);
      expect(TestBed.inject(RecorridoCarritoService).cotizacion()).toBeNull();
    });

    it('mientras comprueba queda deshabilitado y no se envía dos veces', async () => {
      await abrir([itemUnPasajero()]);
      let resolver!: (c: typeof continuacion) => void;
      continuar.mockReturnValue(new Promise<typeof continuacion>((r) => (resolver = r)));
      continuarBtn().click();
      await asentar();
      expect(inactivo(continuarBtn())).toBe(true);
      expect(continuarBtn().getAttribute('aria-busy')).toBe('true');
      expect(texto(continuarBtn())).toContain('Comprobando…');
      continuarBtn().click();
      expect(continuar).toHaveBeenCalledTimes(1);
      resolver(continuacion);
      await asentar();
    });
  });

  describe('C2.8: cliente menor de edad', () => {
    beforeEach(() => abrir([itemUnPasajero()], {}, true));

    it('«Continuar» queda deshabilitado (enfocable) con el aviso de Información', () => {
      expect(continuarBtn().classList).toContain('mat-mdc-button-disabled');
      expect(continuarBtn().getAttribute('aria-disabled')).toBe('true');
      expect(texto(el().querySelector('.carrito__menor')!)).toContain(
        'No puedes continuar con esta cuenta. Para reservar o comprar debes ser mayor de edad. Puedes guardar vuelos en tu carrito.',
      );
    });

    it('no llama a la API al pulsar, pero sí puede cambiar, quitar y vaciar', async () => {
      continuarBtn().click();
      await asentar();
      expect(continuar).not.toHaveBeenCalled();
      expect(botonConTexto('Vaciar carrito')).toBeTruthy();
      expect(botonConTexto('Quitar')).toBeTruthy();
      expect(
        el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')?.disabled,
      ).toBe(false);
    });
  });

  it('el aviso de menor no aparece con un cliente adulto', async () => {
    await abrir([itemUnPasajero()]);
    expect(el().querySelector('.carrito__menor')).toBeNull();
  });
});
