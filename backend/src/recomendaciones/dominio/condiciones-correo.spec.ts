import {
  debeEnviarCorreo,
  HechosCorreo,
  vuelosNuevosParaCorreo,
} from './condiciones-correo';

const ahora = new Date('2030-06-10T12:00:00Z');
const hace = (horas: number) => new Date(ahora.getTime() - horas * 3_600_000);
const dias = (d: number) => hace(d * 24);

/** Hechos con los que sí sale el correo; cada prueba cambia uno. */
const base = (parcial: Partial<HechosCorreo> = {}): HechosCorreo => ({
  ahora,
  clienteActivo: true,
  ultimaNotificada: false,
  ultimaVista: false,
  fechaUltimaActividad: hace(48),
  fechaUltimoPago: null,
  fechaUltimoCorreo: null,
  vuelosNuevosParaCorreo: 2,
  ...parcial,
});

describe('debeEnviarCorreo (RC4, RV16, P4a, P8a)', () => {
  it('sale con todas las condiciones', () => {
    expect(debeEnviarCorreo(base())).toBe(true);
  });

  it('sale con un pago y un correo anteriores a los 7 días', () => {
    expect(
      debeEnviarCorreo(
        base({ fechaUltimoPago: dias(8), fechaUltimoCorreo: dias(9) }),
      ),
    ).toBe(true);
  });

  it('no sale a un cliente que no está ACTIVO (RV16)', () => {
    expect(debeEnviarCorreo(base({ clienteActivo: false }))).toBe(false);
  });

  it('no sale si la última recomendación ya se notificó', () => {
    expect(debeEnviarCorreo(base({ ultimaNotificada: true }))).toBe(false);
  });

  it('no sale si la última recomendación ya se vio (P4a)', () => {
    expect(debeEnviarCorreo(base({ ultimaVista: true }))).toBe(false);
  });

  it.each([
    ['hace 1 h', hace(1), false],
    ['hace exactamente 24 h', hace(24), false],
    ['hace 24 h 1 min', new Date(hace(24).getTime() - 60_000), true],
  ] as [string, Date, boolean][])(
    'actividad %s: más de 24 h sin actividad',
    (_n, fecha, esperado) => {
      expect(debeEnviarCorreo(base({ fechaUltimaActividad: fecha }))).toBe(
        esperado,
      );
    },
  );

  it.each([
    ['hace 1 día', dias(1), false],
    ['hace exactamente 7 días', dias(7), false],
    ['hace 8 días', dias(8), true],
  ] as [string, Date, boolean][])('pago %s (P8a)', (_n, fecha, esperado) => {
    expect(debeEnviarCorreo(base({ fechaUltimoPago: fecha }))).toBe(esperado);
  });

  it.each([
    ['hace 2 días', dias(2), false],
    ['hace exactamente 7 días', dias(7), false],
    ['hace 8 días', dias(8), true],
  ] as [string, Date, boolean][])(
    'correo anterior %s',
    (_n, fecha, esperado) => {
      expect(debeEnviarCorreo(base({ fechaUltimoCorreo: fecha }))).toBe(
        esperado,
      );
    },
  );

  it('no sale sin vuelos distintos de los del último correo', () => {
    expect(debeEnviarCorreo(base({ vuelosNuevosParaCorreo: 0 }))).toBe(false);
  });
});

describe('vuelosNuevosParaCorreo', () => {
  it('sin correo anterior, todos son nuevos', () => {
    expect(vuelosNuevosParaCorreo([3, 1, 2], [])).toEqual([3, 1, 2]);
  });

  it('quita los del último correo y conserva el orden', () => {
    expect(vuelosNuevosParaCorreo([3, 1, 2, 9], [1, 3])).toEqual([2, 9]);
  });

  it('si todos ya estaban, no queda ninguno', () => {
    expect(vuelosNuevosParaCorreo([1, 2], [2, 1, 5])).toEqual([]);
  });

  it('sin válidos, no queda ninguno', () => {
    expect(vuelosNuevosParaCorreo([], [1])).toEqual([]);
  });
});
