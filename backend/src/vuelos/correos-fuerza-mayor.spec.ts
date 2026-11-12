import { Clase } from '../common/enums/clase.enum';
import { TipoResolucion } from '../common/enums/tipo-resolucion.enum';
import { armarCorreos } from './correos-fuerza-mayor';

const VUELO = {
  codigoVuelo: 1019,
  origen: 'Bogotá',
  destino: 'Medellín',
  salida: 'Sale el 18/11/2026 a las 14:20 · Bogotá, UTC-5',
  motivo: 'Tormenta',
};
const reint = (viajero: string, correoViajero: string) => ({
  viajero,
  clase: Clase.ECONOMICA,
  tipo: TipoResolucion.REINTEGRAR,
  monto: '100000',
  correoViajero,
});

describe('armarCorreos (V11, V12, Clarificación 5)', () => {
  it('un correo por reserva al comprador y uno por viajero con otro correo; el viajero con el mismo correo (sin mayúsculas) no recibe otro', () => {
    const correos = armarCorreos({
      vuelo: VUELO,
      reservas: [
        {
          codigoReserva: 'R000001',
          correoComprador: 'ana@correo.co',
          tarjetaUltimos4: '4417',
          tiquetes: [
            reint('Ana', 'ANA@correo.co'),
            reint('Beto', 'beto@correo.co'),
            reint('Sin correo', ''),
          ],
        },
        {
          codigoReserva: 'R000002',
          correoComprador: 'luis@correo.co',
          tiquetes: [reint('Luis', 'luis@correo.co')],
        },
      ],
      sinPago: [{ codigoReserva: 'R000003', correoComprador: 'x@correo.co' }],
    });
    expect(correos.map((c) => c.para)).toEqual([
      'ana@correo.co',
      'beto@correo.co',
      'luis@correo.co',
      'x@correo.co',
    ]);
    expect(correos[0].html).toContain('•••• 4417');
    expect(correos[1].html).not.toContain('••••');
    expect(correos[3].asunto).toBe('Cancelamos tu reserva R000003');
  });

  it('sin reservas ni reservas sin pago no hay correos', () => {
    expect(armarCorreos({ vuelo: VUELO, reservas: [], sinPago: [] })).toEqual(
      [],
    );
  });
});
