import { CHECKIN_RAPIDO_INTENTOS_POR_MINUTO } from './constantes-check-in';
import { IntentosCheckinService } from './intentos-check-in.service';

describe('IntentosCheckinService (CK3, SEG-10)', () => {
  let servicio: IntentosCheckinService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-27T12:00:00Z'));
    servicio = new IntentosCheckinService();
  });
  afterEach(() => jest.useRealTimers());

  const fallar = (ip: string, veces: number) => {
    for (let i = 0; i < veces; i++) {
      servicio.registrarFallo(ip);
    }
  };

  it('sin fallos no bloquea', () => {
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
  });

  it(`con ${CHECKIN_RAPIDO_INTENTOS_POR_MINUTO - 1} fallos aún no bloquea; con ${CHECKIN_RAPIDO_INTENTOS_POR_MINUTO} sí`, () => {
    fallar('1.1.1.1', CHECKIN_RAPIDO_INTENTOS_POR_MINUTO - 1);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
    fallar('1.1.1.1', 1);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(true);
  });

  it('cuenta por IP: otra IP no queda bloqueada', () => {
    fallar('1.1.1.1', CHECKIN_RAPIDO_INTENTOS_POR_MINUTO);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(true);
    expect(servicio.estaBloqueada('2.2.2.2')).toBe(false);
  });

  it('la ventana es deslizante: se libera a medida que los fallos cumplen 60 s', () => {
    fallar('1.1.1.1', 5);
    jest.advanceTimersByTime(30_000);
    fallar('1.1.1.1', 5);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(true);

    // A los 60 s justos los 5 primeros salen de la ventana.
    jest.advanceTimersByTime(30_000);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
    fallar('1.1.1.1', 5);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(true);

    // Pasados otros 60 s no queda ninguno.
    jest.advanceTimersByTime(60_000);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
  });

  it('antes de los 60 s los fallos siguen contando', () => {
    fallar('1.1.1.1', CHECKIN_RAPIDO_INTENTOS_POR_MINUTO);
    jest.advanceTimersByTime(59_999);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(true);
    jest.advanceTimersByTime(1);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
  });

  it('limpiar borra todos los contadores', () => {
    fallar('1.1.1.1', CHECKIN_RAPIDO_INTENTOS_POR_MINUTO);
    fallar('2.2.2.2', CHECKIN_RAPIDO_INTENTOS_POR_MINUTO);
    servicio.limpiar();
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
    expect(servicio.estaBloqueada('2.2.2.2')).toBe(false);
  });

  it('borra la clave de una IP sin fallos vigentes (no crece sin límite)', () => {
    fallar('1.1.1.1', 3);
    jest.advanceTimersByTime(61_000);
    expect(servicio.estaBloqueada('1.1.1.1')).toBe(false);
    expect(
      (servicio as unknown as { fallos: Map<string, number[]> }).fallos.size,
    ).toBe(0);
  });
});
