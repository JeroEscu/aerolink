import { Clase } from '../../common/enums/clase.enum';
import { plantillaReservaConfirmada } from './reserva-confirmada';

const hora = (ciudad: string, zona: string, h: string) => ({
  instante: '2026-11-25T11:40:00.000Z',
  fecha: '25/11/2026',
  hora: h,
  ciudad,
  zona,
});

const DATOS = {
  codigo: 'R000123',
  vuelo: {
    codigo: 1001,
    origen: 'Pereira',
    destino: 'Madrid',
    salida: hora('Pereira', 'UTC-5', '06:40'),
    llegada: hora('Madrid', 'UTC+1', '23:10'),
  },
  clase: Clase.PRIMERA,
  pasajeros: ['Ana Pérez', 'Luis Gómez'],
  total: '1234567',
  // 2026-11-21 04:59 UTC = 20/11/2026 23:59 en Colombia.
  vencimiento: new Date('2026-11-21T04:59:00.000Z'),
};

describe('plantillaReservaConfirmada (J9, X14)', () => {
  const { asunto, html } = plantillaReservaConfirmada(DATOS);

  it('el asunto lleva el código, el vuelo y la ruta', () => {
    expect(asunto).toBe('Tu reserva R000123 · Vuelo 1001 Pereira → Madrid');
  });

  it('muestra el código, la clase, los pasajeros y el total con puntos', () => {
    expect(html).toContain('R000123');
    expect(html).toContain('Primera clase');
    expect(html).toContain('Ana Pérez, Luis Gómez');
    expect(html).toContain('$ 1.234.567');
  });

  it('la salida y la llegada van en hora local con su zona', () => {
    expect(html).toContain('Sale el 25/11/2026 a las 06:40 · Pereira, UTC-5');
    expect(html).toContain('Llega el 25/11/2026 a las 23:10 · Madrid, UTC+1');
  });

  it('el plazo va en hora de Colombia', () => {
    expect(html).toContain('Paga antes del 20/11/2026 a las 23:59');
  });

  it('avisa que la reserva vence y libera los cupos', () => {
    expect(html).toContain('la reserva vence y los cupos se liberan');
  });

  it('escapa el HTML de los nombres', () => {
    const { html: otro } = plantillaReservaConfirmada({
      ...DATOS,
      pasajeros: ['<script>alert(1)</script>'],
    });
    expect(otro).not.toContain('<script>');
    expect(otro).toContain('&lt;script&gt;');
  });
});
