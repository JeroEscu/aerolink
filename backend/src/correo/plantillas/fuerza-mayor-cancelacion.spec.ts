import { Clase } from '../../common/enums/clase.enum';
import { TipoTarjeta } from '../../common/enums/tipo-tarjeta.enum';
import {
  DatosVueloCancelado,
  plantillaFuerzaMayorAvisoSolucion,
  plantillaFuerzaMayorInformativoViajero,
  plantillaFuerzaMayorReembolsoInmediatoComprador,
  plantillaFuerzaMayorReembolsoInmediatoViajero,
  textoPlazoColombia,
} from './fuerza-mayor';

const VUELO: DatosVueloCancelado = {
  codigoVuelo: 1019,
  origen: 'Bogotá',
  destino: 'Medellín',
  salida: 'Sale el 18/11/2026 a las 14:20 · Bogotá, UTC-5',
  motivo: 'Cierre del aeropuerto por tormenta',
};

describe('textoPlazoColombia (E8)', () => {
  it('escribe fecha y hora de Colombia, no UTC', () => {
    expect(textoPlazoColombia(new Date('2026-11-27T18:00:00Z'))).toBe(
      '27/11/2026 a las 13:00',
    );
  });

  it('cruza la medianoche de Colombia', () => {
    expect(textoPlazoColombia(new Date('2026-12-01T04:59:00Z'))).toBe(
      '30/11/2026 a las 23:59',
    );
  });
});

describe('correo 1 de fuerza mayor: aviso al comprador (E8)', () => {
  const datos = {
    vuelo: VUELO,
    codigoReserva: 'R000500',
    viajeros: [
      { viajero: 'Ana Pérez', clase: Clase.ECONOMICA },
      { viajero: 'Luis Gómez', clase: Clase.PRIMERA },
    ],
    plazo: new Date('2026-11-27T18:00:00Z'),
    enlace: 'http://localhost:4200/mis-viajes/abc/solucion',
  };

  it('lleva asunto, vuelo, motivo, viajeros con su clase, plazo y enlace', () => {
    const { asunto, html } = plantillaFuerzaMayorAvisoSolucion(datos);
    expect(asunto).toBe(
      'Tu vuelo 1019 fue cancelado: elige qué hacemos con tu compra R000500',
    );
    expect(html).toContain('Motivo: Cierre del aeropuerto por tormenta');
    expect(html).toContain('14:20 · Bogotá, UTC-5');
    expect(html).toContain('Ana Pérez (económica)');
    expect(html).toContain('Luis Gómez (primera clase)');
    expect(html).toContain(
      'Tienes hasta el 27/11/2026 a las 13:00 (hora de Colombia)',
    );
    expect(html).toContain(
      'Si no eliges antes del plazo, reembolsaremos todo a la tarjeta del pago.',
    );
    expect(html).toContain(
      'href="http://localhost:4200/mis-viajes/abc/solucion"',
    );
    expect(html).toContain('Elegir la solución');
    expect(html).not.toContain('••••');
  });

  it('escapa los datos del usuario', () => {
    const { html } = plantillaFuerzaMayorAvisoSolucion({
      ...datos,
      vuelo: { ...VUELO, motivo: '<script>x</script>' },
      viajeros: [{ viajero: '<b>Ana</b>', clase: Clase.ECONOMICA }],
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Ana');
  });
});

describe('correo 2 de fuerza mayor: informativo al viajero (E8)', () => {
  it('lleva vuelo, motivo y quién elegirá, sin enlace, plazo ni nombres', () => {
    const { asunto, html } = plantillaFuerzaMayorInformativoViajero({
      vuelo: VUELO,
    });
    expect(asunto).toBe('Tu vuelo 1019 fue cancelado');
    expect(html).toContain('Motivo: Cierre del aeropuerto por tormenta');
    expect(html).toContain(
      'Quien hizo la compra elegirá la solución; te avisaremos por correo.',
    );
    expect(html).not.toContain('href=');
    expect(html).not.toContain('Tienes hasta');
    expect(html).not.toContain('$');
  });
});

describe('correo 3 sin ventana: reembolso inmediato (E7, E8)', () => {
  it('al comprador: monto y tarjeta con tipo y últimos 4', () => {
    const { asunto, html } = plantillaFuerzaMayorReembolsoInmediatoComprador({
      vuelo: VUELO,
      codigoReserva: 'R000500',
      monto: '157250',
      tarjeta: { tipo: TipoTarjeta.DEBITO, ultimos4: '4417' },
    });
    expect(asunto).toBe(
      'Cancelamos el vuelo 1019 y reembolsamos tu compra R000500',
    );
    expect(html).toContain(
      'Reembolsamos $157.250 a Débito •••• 4417. Lamentamos los inconvenientes',
    );
    expect(html).not.toContain('href=');
  });

  it('al viajero: sin monto ni tarjeta', () => {
    const { html } = plantillaFuerzaMayorReembolsoInmediatoViajero({
      vuelo: VUELO,
    });
    expect(html).toContain(
      'Reembolsamos tu tiquete. Lamentamos los inconvenientes',
    );
    expect(html).not.toContain('$');
    expect(html).not.toContain('••••');
  });
});

describe('CK11: línea «Tu pasabordo quedó anulado.» en los correos de la cancelación', () => {
  const LINEA = 'Tu pasabordo quedó anulado.';
  const aviso = {
    vuelo: VUELO,
    codigoReserva: 'R000500',
    viajeros: [{ viajero: 'Ana Pérez', clase: Clase.ECONOMICA }],
    plazo: new Date('2026-11-27T18:00:00Z'),
    enlace: 'http://localhost:4200/mis-viajes/abc/solucion',
  };
  const reembolso = {
    vuelo: VUELO,
    codigoReserva: 'R000500',
    monto: '157250',
    tarjeta: { tipo: TipoTarjeta.DEBITO, ultimos4: '4417' },
  };

  it('el aviso y el informativo la llevan solo si hubo check-in anulado', () => {
    expect(
      plantillaFuerzaMayorAvisoSolucion({ ...aviso, pasabordoAnulado: true })
        .html,
    ).toContain(LINEA);
    expect(plantillaFuerzaMayorAvisoSolucion(aviso).html).not.toContain(
      'pasabordo',
    );
    expect(
      plantillaFuerzaMayorInformativoViajero({
        vuelo: VUELO,
        pasabordoAnulado: true,
      }).html,
    ).toContain(LINEA);
    expect(
      plantillaFuerzaMayorInformativoViajero({ vuelo: VUELO }).html,
    ).not.toContain('pasabordo');
  });

  it('los del reembolso inmediato (comprador y viajero) la llevan solo si hubo check-in anulado', () => {
    expect(
      plantillaFuerzaMayorReembolsoInmediatoComprador({
        ...reembolso,
        pasabordoAnulado: true,
      }).html,
    ).toContain(LINEA);
    expect(
      plantillaFuerzaMayorReembolsoInmediatoComprador(reembolso).html,
    ).not.toContain('pasabordo');
    expect(
      plantillaFuerzaMayorReembolsoInmediatoViajero({
        vuelo: VUELO,
        pasabordoAnulado: true,
      }).html,
    ).toContain(LINEA);
    expect(
      plantillaFuerzaMayorReembolsoInmediatoViajero({ vuelo: VUELO }).html,
    ).not.toContain('pasabordo');
  });
});
