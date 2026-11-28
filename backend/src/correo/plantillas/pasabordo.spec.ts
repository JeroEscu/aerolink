import { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';
import { plantillaPasabordo } from './pasabordo';

const hora = (fecha: string, h: string): HoraVuelo => ({
  instante: '',
  fecha,
  hora: h,
  ciudad: 'Pereira',
  zona: 'UTC-5',
});

const datos = {
  pasajero: 'Camila <Ríos>',
  codigoReserva: 'R000123',
  vuelo: {
    codigo: 1032,
    origen: 'Pereira',
    destino: 'Bogotá',
    salida: hora('28/11/2026', '10:30'),
  },
  silla: '14C',
  horaEmbarque: hora('28/11/2026', '09:50'),
};

describe('plantillaPasabordo (CK8, CK9)', () => {
  it('lleva el asunto, la ruta, la salida con zona, la silla, el embarque y la puerta por asignar', () => {
    const c = plantillaPasabordo(datos);
    expect(c.asunto).toBe('Tu pasabordo del vuelo 1032');
    expect(c.html).toContain('R000123');
    expect(c.html).toContain('Vuelo 1032: Pereira → Bogotá');
    expect(c.html).toContain('Sale el 28/11/2026 a las 10:30');
    expect(c.html).toContain('UTC-5');
    expect(c.html).toContain('Silla: 14C');
    expect(c.html).toContain('Hora de embarque: 09:50');
    expect(c.html).toContain('Puerta: Por asignar');
  });

  it('escapa el nombre del pasajero y no lleva documento ni correo', () => {
    const c = plantillaPasabordo(datos);
    expect(c.html).toContain('Camila &lt;Ríos&gt;');
    expect(c.html).not.toContain('<Ríos>');
    expect(c.html).not.toMatch(/documento/i);
  });
});
