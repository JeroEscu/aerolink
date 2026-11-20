import { Clase } from '../../common/enums/clase.enum';
import { plantillaCompraConfirmada } from './compra-confirmada';

const hora = (ciudad: string) => ({
  instante: '',
  fecha: '18/11/2026',
  hora: '06:40',
  ciudad,
  zona: 'UTC-5',
});

const datos = {
  codigo: 'R000012',
  vuelo: {
    codigo: 1056,
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora('Bogotá'),
    llegada: hora('Medellín'),
  },
  clase: Clase.PRIMERA,
  pasajeros: ['Ana Pérez', 'Luis Gómez'],
};

describe('plantillaCompraConfirmada (K6)', () => {
  it('lleva asunto, código, vuelo, horas con zona, clase y pasajeros', () => {
    const c = plantillaCompraConfirmada({ ...datos, total: '800000' });
    expect(c.asunto).toBe('Tu compra R000012 · Vuelo 1056 Bogotá → Medellín');
    expect(c.html).toContain('R000012');
    expect(c.html).toContain('Sale el 18/11/2026 a las 06:40');
    expect(c.html).toContain('UTC-5');
    expect(c.html).toContain('Primera clase');
    expect(c.html).toContain('Ana Pérez, Luis Gómez');
    expect(c.html).toContain('El asiento lo eliges en el check-in.');
  });

  it('con total lo muestra', () => {
    expect(
      plantillaCompraConfirmada({ ...datos, total: '800000' }).html,
    ).toContain('Total pagado: $ 800.000');
  });

  it('sin total no lo menciona', () => {
    expect(plantillaCompraConfirmada(datos).html).not.toContain('Total');
  });

  it('escapa los nombres', () => {
    const c = plantillaCompraConfirmada({
      ...datos,
      pasajeros: ['<script>alert(1)</script>'],
    });
    expect(c.html).not.toContain('<script>');
    expect(c.html).toContain('&lt;script&gt;');
  });
});
