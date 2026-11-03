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
  puerta: 'A3',
  imagen: null,
};
const PEDIDO: PedidoEdicion = { imagenNueva: false, quitarImagen: false };

describe('cambiosDeEdicion', () => {
  it('sin nada pedido no cambia nada', () => {
    expect(cambiosDeEdicion(ACTUAL, PEDIDO)).toMatchObject({
      alguno: false,
      datos: false,
    });
  });

  it('valores iguales a los guardados no son cambios (otra escritura de la misma salida)', () => {
    const r = cambiosDeEdicion(ACTUAL, {
      ...PEDIDO,
      salida: new Date('2026-06-10T10:00:00-05:00'),
      costoEconomica: 210000,
      costoPrimera: 480000,
      puerta: 'A3',
    });
    expect(r.alguno).toBe(false);
  });

  it('detecta cada cambio y separa datos de puerta', () => {
    const r = cambiosDeEdicion(ACTUAL, {
      ...PEDIDO,
      salida: new Date('2026-06-10T16:00:00Z'),
      costoEconomica: 220000,
    });
    expect(r).toMatchObject({
      salida: true,
      costoEconomica: true,
      costoPrimera: false,
      puerta: false,
      datos: true,
      alguno: true,
    });
  });

  it('solo la puerta no es un cambio de datos; vaciarla (null) sí cambia', () => {
    expect(cambiosDeEdicion(ACTUAL, { ...PEDIDO, puerta: 'B4' })).toMatchObject(
      { puerta: true, datos: false, alguno: true },
    );
    expect(cambiosDeEdicion(ACTUAL, { ...PEDIDO, puerta: null }).puerta).toBe(
      true,
    );
    expect(
      cambiosDeEdicion({ ...ACTUAL, puerta: null }, { ...PEDIDO, puerta: null })
        .puerta,
    ).toBe(false);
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
  it('PROGRAMADO sin ventas edita datos; con ventas, solo la puerta', () => {
    expect(modoEdicion(EstadoVuelo.PROGRAMADO, false)).toBe('DATOS');
    expect(modoEdicion(EstadoVuelo.PROGRAMADO, true)).toBe('PUERTA');
  });

  it('REALIZADO y CANCELADO son solo lectura', () => {
    expect(modoEdicion(EstadoVuelo.REALIZADO, false)).toBe('LECTURA');
    expect(modoEdicion(EstadoVuelo.CANCELADO, true)).toBe('LECTURA');
  });
});
