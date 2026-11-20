import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CambioItem, ItemCarrito } from '../../../core/modelos/carrito';
import { itemCarrito, itemConPromocion } from '../carrito-prueba';
import { ItemDelCarrito, partesDeMarca } from './item-carrito';

describe('ItemDelCarrito (HU17-V1)', () => {
  let fixture: ComponentFixture<ItemDelCarrito>;
  const cambios: CambioItem[] = [];
  const seleccionados: boolean[] = [];
  let quitados = 0;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const boton = (nombre: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${nombre}"]`)!;

  async function crear(item: ItemCarrito, seleccionado = true): Promise<void> {
    fixture = TestBed.createComponent(ItemDelCarrito);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('seleccionado', seleccionado);
    fixture.componentInstance.cambiar.subscribe((c) => cambios.push(c));
    fixture.componentInstance.seleccionar.subscribe((s) => seleccionados.push(s));
    fixture.componentInstance.quitar.subscribe(() => quitados++);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    cambios.length = 0;
    seleccionados.length = 0;
    quitados = 0;
  });

  it('muestra el código, la ruta, la fecha y horas, el precio por tiquete y el subtotal', async () => {
    await crear(itemCarrito());
    const t = texto();
    expect(t).toContain('Vuelo 1056');
    expect(t).toContain('Bogotá → Medellín');
    expect(t).toContain('23/11/2026 · 07:30 → 08:35 · 1 h 05 min');
    expect(t).toContain('Precio por tiquete');
    expect(t).toContain('$ 165.000');
    expect(t).toContain('Subtotal · 2 pasajeros');
    expect(t).toContain('$ 330.000');
  });

  it('con promoción: original tachado, porcentaje y precio final', async () => {
    await crear(itemConPromocion());
    const precio = texto(el().querySelector('.item__precio-valor')!);
    expect(precio).toContain('$ 170.000');
    expect(precio).toContain('-10 %');
    expect(precio).toContain('$ 153.000');
    expect(el().querySelector('s')).not.toBeNull();
  });

  it('C2.1: la casilla tiene el nombre «Seleccionar vuelo 1056» y avisa al marcarla', async () => {
    await crear(itemCarrito(), false);
    const casilla = el().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(casilla.getAttribute('aria-label')).toBe('Seleccionar vuelo 1056');
    expect(casilla.checked).toBe(false);
    casilla.click();
    expect(seleccionados).toEqual([true]);
  });

  it('la clase elegida viene marcada y cambiarla avisa solo la clase', async () => {
    await crear(itemCarrito());
    const opciones = Array.from(
      el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button'),
    );
    expect(opciones.map((b) => texto(b))).toEqual(['Económica', 'Primera clase']);
    expect(texto(el().querySelector('mat-button-toggle.mat-button-toggle-checked')!)).toBe(
      'Económica',
    );
    opciones[1].click();
    expect(cambios).toEqual([{ clase: 'PRIMERA' }]);
    // Pulsar la clase que ya está elegida no cambia nada.
    opciones[0].click();
    expect(cambios).toEqual([{ clase: 'PRIMERA' }]);
  });

  it('el contador sube y baja de uno en uno con nombres accesibles', async () => {
    await crear(itemCarrito());
    expect(texto(el().querySelector('output')!)).toBe('2');
    boton('Agregar un pasajero').click();
    boton('Quitar un pasajero').click();
    expect(cambios).toEqual([{ pasajeros: 3 }, { pasajeros: 1 }]);
  });

  it('el contador no baja de 1 ni sube de 5', async () => {
    await crear(itemCarrito({ pasajeros: 1 }));
    expect(boton('Quitar un pasajero').disabled).toBe(true);
    expect(boton('Agregar un pasajero').disabled).toBe(false);
    await crear(itemCarrito({ pasajeros: 5 }));
    expect(boton('Agregar un pasajero').disabled).toBe(true);
    expect(boton('Quitar un pasajero').disabled).toBe(false);
  });

  it('«Quitar» avisa y su nombre accesible incluye el vuelo', async () => {
    await crear(itemCarrito());
    boton('Quitar el vuelo 1056 del carrito').click();
    expect(quitados).toBe(1);
  });

  it('C2.4: un ítem marcado tiene la casilla deshabilitada y su aviso de Error dentro', async () => {
    await crear(
      itemCarrito({
        marca: {
          motivo: 'CUPO_INSUFICIENTE',
          mensaje:
            'No hay cupos suficientes. En Económica solo quedan 2 cupos y pides 3. Baja los pasajeros o cambia de clase para poder seleccionarlo.',
        },
      }),
      false,
    );
    expect(el().querySelector('input[type="checkbox"]')!.hasAttribute('disabled')).toBe(true);
    expect(el().querySelector('.item--marcado')).not.toBeNull();
    const aviso = el().querySelector('app-aviso')!;
    expect(aviso.getAttribute('role')).toBe('alert');
    expect(texto(el().querySelector('.item__marca-titulo')!)).toBe('No hay cupos suficientes.');
    expect(texto(aviso)).toContain('En Económica solo quedan 2 cupos y pides 3.');
  });

  it('sin marca no hay aviso ni fondo de ítem marcado', async () => {
    await crear(itemCarrito());
    expect(el().querySelector('app-aviso')).toBeNull();
    expect(el().querySelector('.item--marcado')).toBeNull();
  });

  describe('partesDeMarca', () => {
    it.each([
      [
        'Superas el límite de 5 tiquetes. Ya tienes 4.',
        'Superas el límite de 5 tiquetes.',
        'Ya tienes 4.',
      ],
      ['Sin punto', 'Sin punto', ''],
    ])('%s', (mensaje, titulo, detalle) => {
      expect(partesDeMarca(mensaje)).toEqual({ titulo, detalle });
    });
  });
});
