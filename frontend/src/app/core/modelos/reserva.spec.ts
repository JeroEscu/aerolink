import { textoFecha, textoFechaHora, textoPagaAntes, textoPasajeros } from './reserva';

describe('modelo de reservas', () => {
  it('textoPagaAntes muestra la hora de Colombia, no la de UTC', () => {
    // 14:41 UTC es 09:41 en Colombia (UTC-5)
    expect(textoPagaAntes('2026-11-17T14:41:00.000Z')).toBe(
      'Paga antes del 17/11/2026 a las 09:41',
    );
  });

  it('textoFechaHora cruza la medianoche de Colombia, no la de UTC', () => {
    // 04:59 UTC del 21 es 23:59 del 20 en Colombia; 05:00 UTC ya es el 21
    expect(textoFechaHora('2026-11-21T04:59:00.000Z')).toBe('20/11/2026 a las 23:59');
    expect(textoFechaHora('2026-11-21T05:00:00.000Z')).toBe('21/11/2026 a las 00:00');
  });

  it('textoFecha da solo el día, en hora de Colombia', () => {
    expect(textoFecha('2026-11-21T04:59:00.000Z')).toBe('20/11/2026');
    expect(textoFecha('2026-11-21T05:00:00.000Z')).toBe('21/11/2026');
  });

  it('textoPasajeros usa el singular con 1', () => {
    expect(textoPasajeros(1)).toBe('1 pasajero');
    expect(textoPasajeros(3)).toBe('3 pasajeros');
  });
});
