import { Clase } from '../../common/enums/clase.enum';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import {
  DatosVueloCancelado,
  SolucionTiquete,
  plantillaFuerzaMayorComprador,
  plantillaFuerzaMayorViajero,
} from './fuerza-mayor';

const VUELO: DatosVueloCancelado = {
  codigoVuelo: 1019,
  origen: 'Bogotá',
  destino: 'Medellín',
  salida: 'Sale el 18/11/2026 a las 14:20 · Bogotá, UTC-5',
  motivo: 'Huelga o paro del personal',
};
const REEMBOLSADO: SolucionTiquete = {
  viajero: 'Marta Ruiz',
  clase: Clase.ECONOMICA,
  tipo: TipoResolucion.REINTEGRAR,
  monto: '157250',
};

describe('correo 3 automático (E7, E8)', () => {
  it('el comprador y el viajero leen que no se eligió a tiempo; sin la bandera no sale', () => {
    const comprador = plantillaFuerzaMayorComprador({
      vuelo: VUELO,
      codigoReserva: 'R000500',
      tiquetes: [REEMBOLSADO],
      tarjetaUltimos4: '4417',
      automatico: true,
    });
    expect(comprador.html).toContain(
      'No se eligió una solución a tiempo, así que reembolsamos tu compra.',
    );
    expect(comprador.html).toContain('reintegro de $157.250');
    expect(comprador.html).toContain('•••• 4417');
    const viajero = plantillaFuerzaMayorViajero({
      vuelo: VUELO,
      tiquete: REEMBOLSADO,
      automatico: true,
    });
    expect(viajero.html).toContain(
      'No se eligió una solución a tiempo, así que reembolsamos tu tiquete.',
    );
    expect(viajero.html).not.toContain('••••');
    expect(
      plantillaFuerzaMayorComprador({
        vuelo: VUELO,
        codigoReserva: 'R000500',
        tiquetes: [REEMBOLSADO],
      }).html,
    ).not.toContain('No se eligió');
  });
});
