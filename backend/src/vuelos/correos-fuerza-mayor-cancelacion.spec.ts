import { Clase } from '../common/enums/clase.enum';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { armarCorreosCancelacion } from './correos-fuerza-mayor';

const VUELO = {
  codigoVuelo: 1019,
  origen: 'Bogotá',
  destino: 'Medellín',
  salida: 'Sale el 18/11/2026 a las 14:20 · Bogotá, UTC-5',
  motivo: 'Tormenta',
};
const PLAZO = new Date('2026-11-27T18:00:00Z');
const base = { vuelo: VUELO, urlBase: 'http://localhost:4200' };

const pendiente = (
  idReserva: string,
  codigoReserva: string,
  correoComprador: string,
  correos: string[],
) => ({
  idReserva,
  codigoReserva,
  correoComprador,
  plazo: PLAZO,
  viajeros: correos.map((correo, i) => ({
    viajero: `Viajero ${i}`,
    clase: Clase.ECONOMICA,
    correo,
  })),
});

describe('armarCorreosCancelacion (E8, clarificación 4)', () => {
  it('con ventana: un aviso con enlace por reserva y un informativo por viajero con otro correo', () => {
    const correos = armarCorreosCancelacion({
      ...base,
      pendientes: [
        pendiente('id-1', 'R000500', 'camila@correo.co', [
          'CAMILA@correo.co',
          'beto@correo.co',
          '',
        ]),
        pendiente('id-2', 'R000501', 'mateo@correo.co', ['mateo@correo.co']),
      ],
      reembolsadas: [],
      sinPago: [{ codigoReserva: 'R000600', correoComprador: 'x@correo.co' }],
    });
    expect(correos.map((c) => c.para)).toEqual([
      'camila@correo.co',
      'beto@correo.co',
      'mateo@correo.co',
      'x@correo.co',
    ]);
    expect(correos[0].asunto).toContain(
      'elige qué hacemos con tu compra R000500',
    );
    expect(correos[0].html).toContain('/mis-viajes/id-1/solucion');
    expect(correos[1].asunto).toBe('Tu vuelo 1019 fue cancelado');
    expect(correos[1].html).not.toContain('href=');
    expect(correos[2].html).toContain('/mis-viajes/id-2/solucion');
    expect(correos[3].asunto).toBe('Cancelamos tu reserva R000600');
  });

  it('el informativo no lleva el nombre del comprador', () => {
    const [, informativo] = armarCorreosCancelacion({
      ...base,
      pendientes: [
        pendiente('id-1', 'R000500', 'camila@correo.co', ['beto@correo.co']),
      ],
      reembolsadas: [],
      sinPago: [],
    });
    expect(informativo.html).not.toContain('Camila');
    expect(informativo.html).not.toContain('R000500');
  });

  it('una dirección recibe un solo informativo aunque viaje en dos reservas', () => {
    const correos = armarCorreosCancelacion({
      ...base,
      pendientes: [
        pendiente('id-1', 'R000500', 'camila@correo.co', ['beto@correo.co']),
        pendiente('id-2', 'R000501', 'mateo@correo.co', ['Beto@correo.co']),
      ],
      reembolsadas: [],
      sinPago: [],
    });
    expect(correos.map((c) => c.para)).toEqual([
      'camila@correo.co',
      'beto@correo.co',
      'mateo@correo.co',
    ]);
  });

  it('sin ventana: solo el correo del reembolso, sin aviso ni informativo, y el viajero sin monto', () => {
    const correos = armarCorreosCancelacion({
      ...base,
      pendientes: [],
      reembolsadas: [
        {
          codigoReserva: 'R000502',
          correoComprador: 'pedro@correo.co',
          monto: '200000',
          tarjeta: { tipo: TipoTarjeta.DEBITO, ultimos4: '4417' },
          correosViajeros: ['pedro@correo.co', 'sara@correo.co'],
        },
      ],
      sinPago: [],
    });
    expect(correos.map((c) => c.para)).toEqual([
      'pedro@correo.co',
      'sara@correo.co',
    ]);
    expect(correos[0].html).toContain(
      'Reembolsamos $200.000 a Débito •••• 4417',
    );
    expect(correos[1].html).toContain('Reembolsamos tu tiquete');
    expect(correos[1].html).not.toContain('$');
    for (const c of correos) {
      expect(c.html).not.toContain('Tienes hasta');
      expect(c.html).not.toContain('href=');
    }
  });

  it('sin nada que avisar no hay correos', () => {
    expect(
      armarCorreosCancelacion({
        ...base,
        pendientes: [],
        reembolsadas: [],
        sinPago: [],
      }),
    ).toEqual([]);
  });
});

describe('armarCorreosCancelacion: pasabordo anulado (CK11)', () => {
  const LINEA = 'Tu pasabordo quedó anulado.';

  it('con ventana: el aviso la lleva si algún tiquete tenía check-in y el informativo solo el viajero afectado', () => {
    const correos = armarCorreosCancelacion({
      ...base,
      pendientes: [
        {
          ...pendiente('id-1', 'R000500', 'camila@correo.co', [
            'beto@correo.co',
            'luis@correo.co',
          ]),
          pasabordoAnulado: true,
          correosPasabordoAnulado: ['BETO@correo.co'],
        },
      ],
      reembolsadas: [],
      sinPago: [],
    });
    const porCorreo = new Map(
      correos.map((c) => [c.para, c.html.includes(LINEA)]),
    );
    expect(porCorreo.get('camila@correo.co')).toBe(true);
    expect(porCorreo.get('beto@correo.co')).toBe(true);
    expect(porCorreo.get('luis@correo.co')).toBe(false);
  });

  it('sin ventana: el correo del reembolso del comprador y el del viajero afectado la llevan', () => {
    const correos = armarCorreosCancelacion({
      ...base,
      pendientes: [],
      reembolsadas: [
        {
          codigoReserva: 'R000500',
          correoComprador: 'camila@correo.co',
          monto: '100000',
          tarjeta: { tipo: TipoTarjeta.DEBITO, ultimos4: '4417' },
          correosViajeros: ['beto@correo.co', 'luis@correo.co'],
          pasabordoAnulado: true,
          correosPasabordoAnulado: ['luis@correo.co'],
        },
      ],
      sinPago: [],
    });
    const porCorreo = new Map(
      correos.map((c) => [c.para, c.html.includes(LINEA)]),
    );
    expect(porCorreo.get('camila@correo.co')).toBe(true);
    expect(porCorreo.get('beto@correo.co')).toBe(false);
    expect(porCorreo.get('luis@correo.co')).toBe(true);
  });

  it('sin check-in anulado ningún correo habla del pasabordo', () => {
    const correos = armarCorreosCancelacion({
      ...base,
      pendientes: [
        pendiente('id-1', 'R000500', 'camila@correo.co', ['beto@correo.co']),
      ],
      reembolsadas: [],
      sinPago: [],
    });
    expect(correos.every((c) => !c.html.includes('pasabordo'))).toBe(true);
  });
});
