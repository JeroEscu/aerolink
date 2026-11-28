import { plantillaCompraCancelada } from './compra-cancelada';

const datos = {
  codigo: 'R000123',
  vuelo: {
    codigo: 1015,
    origen: 'Cali',
    destino: 'Cartagena',
    salida: {
      instante: '',
      fecha: '26/11/2026',
      hora: '06:40',
      ciudad: 'Cali',
      zona: 'UTC-5',
    },
  },
  pasajeros: ['Ana Pérez', 'Luis Gómez'],
};

describe('plantillaCompraCancelada (L3, CFG-4)', () => {
  it('sin reintegro lleva asunto, código, vuelo, salida con zona y pasajeros, sin monto ni tarjeta', () => {
    const c = plantillaCompraCancelada(datos);
    expect(c.asunto).toBe('Compra R000123 cancelada');
    expect(c.html).toContain('R000123');
    expect(c.html).toContain('Vuelo 1015: Cali → Cartagena');
    expect(c.html).toContain('Sale el 26/11/2026 a las 06:40');
    expect(c.html).toContain('UTC-5');
    expect(c.html).toContain('Ana Pérez, Luis Gómez');
    expect(c.html).not.toContain('Reintegramos');
    expect(c.html).not.toContain('••••');
  });

  it('con reintegro muestra el monto con «$» pegado y la tarjeta', () => {
    const c = plantillaCompraCancelada({
      ...datos,
      reintegro: {
        monto: '1200000',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      },
    });
    expect(c.html).toContain('Reintegramos $1.200.000 a Débito •••• 4417.');
    expect(c.html).not.toContain('$ 1');
  });

  it('CK11: con check-in anulado agrega «Tu pasabordo quedó anulado.»; sin él, no', () => {
    expect(
      plantillaCompraCancelada({ ...datos, pasabordoAnulado: true }).html,
    ).toContain('Tu pasabordo quedó anulado.');
    expect(plantillaCompraCancelada(datos).html).not.toContain('pasabordo');
    expect(
      plantillaCompraCancelada({ ...datos, pasabordoAnulado: false }).html,
    ).not.toContain('pasabordo');
  });

  it('escapa el HTML de los nombres', () => {
    const c = plantillaCompraCancelada({
      ...datos,
      pasajeros: ['<b>Ana</b>'],
    });
    expect(c.html).not.toContain('<b>Ana</b>');
    expect(c.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
  });
});
