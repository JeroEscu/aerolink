import { Clase } from '../../common/enums/clase.enum';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import {
  DatosVueloCancelado,
  SolucionTiquete,
  plantillaFuerzaMayorComprador,
  plantillaFuerzaMayorReservaSinPago,
  plantillaFuerzaMayorViajero,
} from './fuerza-mayor';

const VUELO: DatosVueloCancelado = {
  codigoVuelo: 1019,
  origen: 'Bogotá',
  destino: 'Medellín',
  salida: 'Sale el 18/11/2026 a las 14:20 · Bogotá, UTC-5',
  motivo: 'Cierre del aeropuerto por tormenta',
};

const REPROGRAMADO: SolucionTiquete = {
  viajero: 'Ana Pérez',
  clase: Clase.ECONOMICA,
  tipo: TipoResolucion.REPROGRAMAR,
  vueloNuevo: {
    codigo: 1020,
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: 'Sale el 19/11/2026 a las 08:00 · Bogotá, UTC-5',
    codigoReserva: 'R000231',
  },
};
const REUBICADO: SolucionTiquete = {
  ...REPROGRAMADO,
  viajero: 'Luis Gómez',
  clase: Clase.PRIMERA,
  tipo: TipoResolucion.REUBICAR,
  vueloNuevo: {
    codigo: 1031,
    origen: 'Bogotá',
    destino: 'Miami',
    salida: 'Sale el 19/11/2026 a las 09:30 · Bogotá, UTC-5',
    codigoReserva: 'R000232',
  },
};
const REINTEGRADO: SolucionTiquete = {
  viajero: 'Marta Ruiz',
  clase: Clase.ECONOMICA,
  tipo: TipoResolucion.REINTEGRAR,
  monto: '157250',
};

describe('correo de fuerza mayor al comprador (V12, Clarificación 5)', () => {
  it('cuenta cada solución con motivo, vuelo y código nuevos, monto y tarjeta', () => {
    const { asunto, html } = plantillaFuerzaMayorComprador({
      vuelo: VUELO,
      codigoReserva: 'R000100',
      tiquetes: [REPROGRAMADO, REUBICADO, REINTEGRADO],
      tarjetaUltimos4: '4417',
    });
    expect(asunto).toBe('Cancelamos el vuelo 1019 por fuerza mayor');
    expect(html).toContain('Motivo: Cierre del aeropuerto por tormenta');
    expect(html).toContain('14:20 · Bogotá, UTC-5');
    expect(html).toContain('reserva R000100');
    expect(html).toContain(
      'Ana Pérez (económica): reprogramado al vuelo 1020 (Bogotá → Medellín). Sale el 19/11/2026 a las 08:00 · Bogotá, UTC-5. Código de la reserva nueva: R000231.',
    );
    expect(html).toContain(
      'Luis Gómez (primera clase): reubicado al vuelo 1031 (Bogotá → Miami)',
    );
    expect(html).toContain('R000232');
    expect(html).toContain('Marta Ruiz (económica): reintegro de $ 157.250.');
    expect(html).toContain('tarjeta •••• 4417');
  });

  it('sin reintegros no menciona tarjeta', () => {
    const { html } = plantillaFuerzaMayorComprador({
      vuelo: VUELO,
      codigoReserva: 'R000100',
      tiquetes: [REPROGRAMADO],
    });
    expect(html).not.toContain('tarjeta');
    expect(html).not.toContain('••••');
  });

  it('escapa en HTML el motivo y los nombres', () => {
    const { html } = plantillaFuerzaMayorComprador({
      vuelo: { ...VUELO, motivo: '<script>alert(1)</script>' },
      codigoReserva: 'R000100',
      tiquetes: [{ ...REINTEGRADO, viajero: '<b>Ana</b>' }],
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Ana');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;Ana');
  });
});

describe('correo de fuerza mayor al viajero (V12)', () => {
  it('lleva solo su tiquete y el monto, sin tarjeta', () => {
    const { html } = plantillaFuerzaMayorViajero({
      vuelo: VUELO,
      tiquete: REINTEGRADO,
    });
    expect(html).toContain('Motivo: Cierre del aeropuerto por tormenta');
    expect(html).toContain('Marta Ruiz (económica): reintegro de $ 157.250.');
    expect(html).not.toContain('tarjeta');
    expect(html).not.toContain('••••');
    expect(html).not.toContain('Ana Pérez');
  });

  it('con vuelo nuevo trae salida, zona y código de reserva nuevo', () => {
    const { html } = plantillaFuerzaMayorViajero({
      vuelo: VUELO,
      tiquete: REPROGRAMADO,
    });
    expect(html).toContain('08:00 · Bogotá, UTC-5');
    expect(html).toContain('R000231');
  });

  it('escapa los datos del viajero', () => {
    const { html } = plantillaFuerzaMayorViajero({
      vuelo: VUELO,
      tiquete: { ...REINTEGRADO, viajero: '<i>x</i>' },
    });
    expect(html).not.toContain('<i>x');
  });
});

describe('correo de una reserva sin pago cancelada (V11)', () => {
  it('lleva ruta, salida, motivo y código, sin dinero', () => {
    const { asunto, html } = plantillaFuerzaMayorReservaSinPago({
      vuelo: VUELO,
      codigoReserva: 'R000077',
    });
    expect(asunto).toBe('Cancelamos tu reserva R000077');
    expect(html).toContain('Bogotá → Medellín');
    expect(html).toContain('14:20 · Bogotá, UTC-5');
    expect(html).toContain('Motivo: Cierre del aeropuerto por tormenta');
    expect(html).toContain('R000077');
    expect(html).not.toContain('$');
    expect(html).not.toContain('••••');
  });

  it('escapa el motivo', () => {
    const { html } = plantillaFuerzaMayorReservaSinPago({
      vuelo: { ...VUELO, motivo: '<a href="x">y</a>' },
      codigoReserva: 'R000077',
    });
    expect(html).not.toContain('<a href="x">');
  });
});
