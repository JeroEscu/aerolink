import { Clase } from '../../common/enums/clase.enum';
import {
  MAX_ITEMS_CARRITO,
  cabenEnCarrito,
  marcaItem,
  mensajeLimiteComprados,
} from './reglas-carrito';

describe('MAX_ITEMS_CARRITO (K1)', () => {
  it('es 10', () => {
    expect(MAX_ITEMS_CARRITO).toBe(10);
  });
});

describe('cabenEnCarrito (K1)', () => {
  it.each([
    [0, 2, true],
    [9, 1, true],
    [9, 2, false],
    [10, 1, false],
    [10, 0, true],
  ])('%i actuales + %i nuevos: %p', (actuales, nuevos, esperado) => {
    expect(cabenEnCarrito(actuales, nuevos)).toBe(esperado);
  });
});

describe('marcaItem (N8)', () => {
  const cupos = { [Clase.ECONOMICA]: 2, [Clase.PRIMERA]: 8 };

  it('sin problemas devuelve null (borde exacto: pide los cupos que hay)', () => {
    expect(marcaItem(cupos, Clase.ECONOMICA, 2, 0)).toBeNull();
  });

  it('borde exacto del límite: 3 pagados y pide 2', () => {
    expect(marcaItem(cupos, Clase.ECONOMICA, 2, 3)).toBeNull();
  });

  it('pide más que los cupos de la clase', () => {
    expect(marcaItem(cupos, Clase.ECONOMICA, 3, 0)).toEqual({
      motivo: 'CUPO_INSUFICIENTE',
      mensaje:
        'No hay cupos suficientes. En Económica solo quedan 2 cupos y pides 3. Baja los pasajeros o cambia de clase para poder seleccionarlo.',
    });
  });

  it('con un solo cupo usa el singular', () => {
    const m = marcaItem(
      { [Clase.ECONOMICA]: 1, [Clase.PRIMERA]: 8 },
      Clase.ECONOMICA,
      2,
      0,
    );
    expect(m?.mensaje).toContain('solo quedan 1 cupo y pides 2');
  });

  it('supera el límite con los tiquetes ya pagados', () => {
    expect(marcaItem(cupos, Clase.PRIMERA, 2, 4)).toEqual({
      motivo: 'LIMITE_TIQUETES',
      mensaje:
        'Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes en este vuelo y el máximo es de 5. Con 2 pasajeros más superas el límite; baja a 1 para poder seleccionarlo.',
    });
  });

  it('con 5 pagados no ofrece bajar a 0', () => {
    const m = marcaItem(cupos, Clase.PRIMERA, 1, 5);
    expect(m?.motivo).toBe('LIMITE_TIQUETES');
    expect(m?.mensaje).not.toContain('baja a 0');
  });

  it('el cupo gana sobre el límite cuando fallan los dos', () => {
    expect(marcaItem(cupos, Clase.ECONOMICA, 3, 4)?.motivo).toBe(
      'CUPO_INSUFICIENTE',
    );
  });
});

describe('mensajeLimiteComprados (J3)', () => {
  it('al agregar dice cuántos más puede agregar', () => {
    expect(mensajeLimiteComprados(1056, 3, 'agregar')).toBe(
      'Superas el límite de 5 tiquetes. Ya tienes 3 tiquetes comprados en el vuelo 1056. Solo puedes agregar 2 más.',
    );
  });

  it('al pagar dice «comprar»', () => {
    expect(mensajeLimiteComprados(1056, 4, 'comprar')).toBe(
      'Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes comprados en el vuelo 1056. Solo puedes comprar 1 más.',
    );
  });

  it('sin tiquetes disponibles', () => {
    expect(mensajeLimiteComprados(1056, 5, 'agregar')).toBe(
      'No puedes comprar más tiquetes en el vuelo 1056.',
    );
  });
});
