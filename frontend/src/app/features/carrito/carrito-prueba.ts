import { ItemCarrito } from '../../core/modelos/carrito';

/** Datos de ejemplo para las pruebas del carrito y su recorrido (no se usan en la aplicación). */

const hora = (fecha: string, h: string, ciudad: string) => ({
  instante: '2026-11-26T11:40:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

/** Un ítem Económica con 2 pasajeros del vuelo 1056 (Bogotá → Medellín), sin promoción. */
export function itemCarrito(parcial: Partial<ItemCarrito> = {}): ItemCarrito {
  return {
    id: 'a1111111-1111-4111-8111-111111111111',
    vuelo: {
      codigo: 1056,
      tipo: 'NACIONAL',
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: hora('23/11/2026', '07:30', 'Bogotá'),
      llegada: hora('23/11/2026', '08:35', 'Medellín'),
      duracionMinutos: 65,
    },
    clase: 'ECONOMICA',
    pasajeros: 2,
    precios: {
      ECONOMICA: { costo: '165000', precio: '165000', porcentajeDescuento: 0, cupos: 40 },
      PRIMERA: { costo: '350000', precio: '350000', porcentajeDescuento: 0, cupos: 8 },
    },
    subtotal: '330000',
    marca: null,
    ...parcial,
  };
}

/** Un segundo ítem: el vuelo 1055 (Medellín → Bogotá) con 10 % de descuento en Económica. */
export function itemConPromocion(parcial: Partial<ItemCarrito> = {}): ItemCarrito {
  return itemCarrito({
    id: 'b2222222-2222-4222-8222-222222222222',
    vuelo: {
      codigo: 1055,
      tipo: 'NACIONAL',
      origen: 'Medellín',
      destino: 'Bogotá',
      salida: hora('26/11/2026', '06:40', 'Medellín'),
      llegada: hora('26/11/2026', '07:45', 'Bogotá'),
      duracionMinutos: 65,
    },
    precios: {
      ECONOMICA: { costo: '170000', precio: '153000', porcentajeDescuento: 10, cupos: 42 },
      PRIMERA: { costo: '355000', precio: '319500', porcentajeDescuento: 10, cupos: 6 },
    },
    subtotal: '306000',
    ...parcial,
  });
}

/** Un tercer ítem: el vuelo 1001 (Pereira → Bogotá) con un pasajero. */
export function itemUnPasajero(parcial: Partial<ItemCarrito> = {}): ItemCarrito {
  return itemCarrito({
    id: 'c3333333-3333-4333-8333-333333333333',
    vuelo: {
      codigo: 1001,
      tipo: 'NACIONAL',
      origen: 'Pereira',
      destino: 'Bogotá',
      salida: hora('20/11/2026', '08:10', 'Pereira'),
      llegada: hora('20/11/2026', '09:05', 'Bogotá'),
      duracionMinutos: 55,
    },
    pasajeros: 1,
    precios: {
      ECONOMICA: { costo: '210000', precio: '210000', porcentajeDescuento: 0, cupos: 30 },
      PRIMERA: { costo: '420000', precio: '420000', porcentajeDescuento: 0, cupos: 5 },
    },
    subtotal: '210000',
    ...parcial,
  });
}
