import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import {
  DatosEditables,
  PedidoEdicion,
  cambiosDeEdicion,
  modoEdicion,
} from './edicion';

const ACTUAL: DatosEditables = {
  salida: new Date('2026-06-10T15:00:00Z'),
  costoEconomica: 210000,
  costoPrimera: 480000,
  imagen: null,
};
const PEDIDO: PedidoEdicion = { imagenNueva: false, quitarImagen: false };

describe('cambiosDeEdicion', () => {
  it('sin nada pedido no cambia nada', () => {
    expect(cambiosDeEdicion(ACTUAL, PEDIDO)).toMatchObject({
      alguno: false,
    });
  });

  it('valores iguales a los guardados no son cambios (otra escritura de la misma salida)', () => {
    const r = cambiosDeEdicion(ACTUAL, {
      ...PEDIDO,
      salida: new Date('2026-06-10T10:00:00-05:00'),
      costoEconomica: 210000,
      costoPrimera: 480000,
    });
    expect(r.alguno).toBe(false);
  });

  it('detecta cada cambio', () => {
    const r = cambiosDeEdicion(ACTUAL, {
      ...PEDIDO,
      salida: new Date('2026-06-10T16:00:00Z'),
      costoEconomica: 220000,
    });
    expect(r).toMatchObject({
      salida: true,
      costoEconomica: true,
      costoPrimera: false,
      imagen: false,
      alguno: true,
    });
  });

  it('el resultado solo trae los cambios de datos', () => {
    expect(Object.keys(cambiosDeEdicion(ACTUAL, PEDIDO)).sort()).toEqual([
      'alguno',
      'costoEconomica',
      'costoPrimera',
      'imagen',
      'salida',
    ]);
  });

  it('imagen nueva cambia; quitar solo cambia si había imagen', () => {
    expect(
      cambiosDeEdicion(ACTUAL, { ...PEDIDO, imagenNueva: true }).imagen,
    ).toBe(true);
    expect(
      cambiosDeEdicion(ACTUAL, { ...PEDIDO, quitarImagen: true }).imagen,
    ).toBe(false);
    expect(
      cambiosDeEdicion(
        { ...ACTUAL, imagen: 'vuelos/x.png' },
        { ...PEDIDO, quitarImagen: true },
      ).imagen,
    ).toBe(true);
  });
});

describe('modoEdicion', () => {
  it('PROGRAMADO sin ventas edita datos; con ventas es CON_VENTAS', () => {
    expect(modoEdicion(EstadoVuelo.PROGRAMADO, false)).toBe('DATOS');
    expect(modoEdicion(EstadoVuelo.PROGRAMADO, true)).toBe('CON_VENTAS');
  });

  it('REALIZADO y CANCELADO son solo lectura', () => {
    expect(modoEdicion(EstadoVuelo.REALIZADO, false)).toBe('LECTURA');
    expect(modoEdicion(EstadoVuelo.CANCELADO, true)).toBe('LECTURA');
  });
});
