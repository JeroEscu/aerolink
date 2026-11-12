import { edadEnColombia } from './edad';

describe('edadEnColombia', () => {
  // 2026-11-12 12:00 en Colombia.
  const ahora = new Date('2026-11-12T17:00:00.000Z');

  it.each([
    ['2017-11-12', 9],
    ['2017-11-13', 8],
    ['2008-11-12', 18],
    ['2008-11-13', 17],
    ['2026-11-12', 0],
    ['1990-02-28', 36],
  ])('nacido el %s tiene %i años', (fecha, edad) => {
    expect(edadEnColombia(fecha, ahora)).toBe(edad);
  });

  it('usa el día de Colombia, no el de UTC', () => {
    // 2026-11-13 02:00 UTC todavía es 12 de noviembre en Colombia.
    expect(
      edadEnColombia('2008-11-13', new Date('2026-11-13T02:00:00.000Z')),
    ).toBe(17);
  });
});
