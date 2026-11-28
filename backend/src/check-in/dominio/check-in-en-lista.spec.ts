import { estadoCheckinEnLista } from './check-in-en-lista';
import type { EstadoCheckinCompra } from './elegibilidad';

describe('estadoCheckinEnLista (CK5)', () => {
  it.each<[EstadoCheckinCompra, string]>([
    ['DISPONIBLE', 'DISPONIBLE'],
    ['NO_HABILITADO', 'NO_HABILITADO'],
    ['COMPLETO', 'COMPLETO'],
    ['CERRADO', 'NO_APLICA'],
    ['VUELO_CANCELADO', 'NO_APLICA'],
    ['COMPRA_CANCELADA', 'NO_APLICA'],
    ['SIN_PAGAR', 'NO_APLICA'],
    ['RESERVA_CANCELADA', 'NO_APLICA'],
  ])('%s se ve como %s', (entrada, esperado) => {
    expect(estadoCheckinEnLista(entrada)).toBe(esperado);
  });
});
