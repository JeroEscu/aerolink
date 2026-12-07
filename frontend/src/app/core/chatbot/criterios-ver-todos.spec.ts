import { describe, expect, it } from 'vitest';
import { estadoDeUrl } from '../vuelos/criterios-url';
import { parametrosVerTodos } from './criterios-ver-todos';

const ORIGEN = '11111111-1111-4111-8111-111111111111';

describe('parametrosVerTodos', () => {
  it('manda solo las claves presentes y los números como texto', () => {
    expect(
      parametrosVerTodos({ origen: ORIGEN, precioMaximo: 500000, duracionMaxima: 3, codigo: 12 }),
    ).toEqual({ origen: ORIGEN, precioMaximo: '500000', duracionMaxima: '3', codigo: '12' });
  });

  it('sin criterios no manda nada', () => {
    expect(parametrosVerTodos({})).toEqual({});
  });

  it('la pantalla de búsqueda lee exactamente esos nombres y valores', () => {
    const params = parametrosVerTodos({
      origen: ORIGEN,
      fechaDesde: '2026-12-12',
      fechaHasta: '2026-12-13',
      horaDesde: '12:00',
      horaHasta: '18:59',
      precioMinimo: 100000,
      precioMaximo: 900000,
      clase: 'PRIMERA',
      tipo: 'NACIONAL',
      duracionMaxima: 4,
      codigo: 7,
      orden: 'PRECIO_ASC',
    });
    const estado = estadoDeUrl({ get: (n) => params[n] ?? null });
    expect(estado.criterios).toMatchObject({
      origen: ORIGEN,
      fechaDesde: '2026-12-12',
      fechaHasta: '2026-12-13',
      horaDesde: '12:00',
      horaHasta: '18:59',
      precioMinimo: 100000,
      precioMaximo: 900000,
      clase: 'PRIMERA',
      tipo: 'NACIONAL',
      duracionMaxima: 4,
      codigo: 7,
    });
    expect(estado.orden).toBe('PRECIO_ASC');
  });
});
