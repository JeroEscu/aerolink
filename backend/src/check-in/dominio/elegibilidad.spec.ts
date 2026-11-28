import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  DatosCompraCheckin,
  dentroDeVentana,
  estadoCheckinCompra,
  estadoCheckinViajero,
  mensajeYaHecho,
  motivoNoElegible,
  ventanaCheckin,
} from './elegibilidad';
import { CASOS_ELEGIBILIDAD, SALIDA_CASOS } from './elegibilidad.casos';

const salida = new Date(SALIDA_CASOS);
const origen = { zona: 'America/Bogota', ciudad: 'Pereira' };
const H = 3_600_000;

describe('elegibilidad del check-in: tabla de casos (CK2, CK7)', () => {
  it.each(CASOS_ELEGIBILIDAD.map((c) => [c.nombre, c] as const))(
    '%s',
    (_n, caso) => {
      const ahora = new Date(salida.getTime() + caso.ahoraRespectoDeSalida);
      const compra = {
        ...caso.compra,
        salida,
      } as unknown as DatosCompraCheckin;
      expect(estadoCheckinCompra(compra, ahora)).toBe(caso.estado);
    },
  );
});

describe('ventanaCheckin y dentroDeVentana', () => {
  it('nacional: abre a 24 h y cierra a 1 h', () => {
    const v = ventanaCheckin(salida, TipoVuelo.NACIONAL);
    expect(v.apertura.getTime()).toBe(salida.getTime() - 24 * H);
    expect(v.cierre.getTime()).toBe(salida.getTime() - H);
  });

  it('internacional: abre a 24 h y cierra a 3 h', () => {
    const v = ventanaCheckin(salida, TipoVuelo.INTERNACIONAL);
    expect(v.apertura.getTime()).toBe(salida.getTime() - 24 * H);
    expect(v.cierre.getTime()).toBe(salida.getTime() - 3 * H);
  });

  it('dentroDeVentana incluye los dos extremos y excluye un milisegundo fuera', () => {
    const v = ventanaCheckin(salida, TipoVuelo.NACIONAL);
    const dentro = (ms: number) =>
      dentroDeVentana(salida, TipoVuelo.NACIONAL, new Date(ms));
    expect(dentro(v.apertura.getTime())).toBe(true);
    expect(dentro(v.cierre.getTime())).toBe(true);
    expect(dentro(v.apertura.getTime() - 1)).toBe(false);
    expect(dentro(v.cierre.getTime() + 1)).toBe(false);
  });
});

describe('estadoCheckinViajero', () => {
  it('con check-in confirmado es HECHO, sin importar el estado de la compra', () => {
    expect(estadoCheckinViajero('DISPONIBLE', true)).toBe('HECHO');
    expect(estadoCheckinViajero('CERRADO', true)).toBe('HECHO');
  });

  it('sin check-in es ELEGIBLE solo si la compra admite check-in', () => {
    expect(estadoCheckinViajero('DISPONIBLE', false)).toBe('ELEGIBLE');
    expect(estadoCheckinViajero('NO_HABILITADO', false)).toBe('NO_ELEGIBLE');
    expect(estadoCheckinViajero('CERRADO', false)).toBe('NO_ELEGIBLE');
    expect(estadoCheckinViajero('COMPRA_CANCELADA', false)).toBe('NO_ELEGIBLE');
    expect(estadoCheckinViajero('VUELO_CANCELADO', false)).toBe('NO_ELEGIBLE');
    expect(estadoCheckinViajero('SIN_PAGAR', false)).toBe('NO_ELEGIBLE');
  });
});

describe('motivoNoElegible (plan §6.9)', () => {
  const datos = { salida, tipoVuelo: TipoVuelo.NACIONAL, origen };

  it('no habilitado: fecha y hora de apertura en la zona del origen', () => {
    expect(motivoNoElegible('NO_HABILITADO', datos)).toBe(
      'El check-in de este vuelo abre el 09/12/2026 a las 10:00, hora de Pereira (UTC-5).',
    );
  });

  it('cerrado: fecha y hora de cierre (1 h antes en nacional, 3 h en internacional)', () => {
    expect(motivoNoElegible('CERRADO', datos)).toBe(
      'El check-in de este vuelo cerró el 10/12/2026 a las 09:00, hora de Pereira (UTC-5).',
    );
    expect(
      motivoNoElegible('CERRADO', {
        ...datos,
        tipoVuelo: TipoVuelo.INTERNACIONAL,
      }),
    ).toBe(
      'El check-in de este vuelo cerró el 10/12/2026 a las 07:00, hora de Pereira (UTC-5).',
    );
  });

  it('la zona sale del origen', () => {
    const madrid = { zona: 'Europe/Madrid', ciudad: 'Madrid' };
    expect(
      motivoNoElegible('NO_HABILITADO', { ...datos, origen: madrid }),
    ).toBe(
      'El check-in de este vuelo abre el 09/12/2026 a las 16:00, hora de Madrid (UTC+1).',
    );
  });

  it.each([
    ['SIN_PAGAR', 'Esta reserva aún no está pagada'],
    ['RESERVA_CANCELADA', 'Esta reserva fue cancelada'],
    ['COMPRA_CANCELADA', 'Esta compra fue cancelada.'],
    ['VUELO_CANCELADO', 'Este vuelo fue cancelado.'],
  ] as const)('%s', (estado, texto) => {
    expect(motivoNoElegible(estado, datos)).toBe(texto);
  });

  it('DISPONIBLE y COMPLETO no tienen motivo', () => {
    expect(motivoNoElegible('DISPONIBLE', datos)).toBeNull();
    expect(motivoNoElegible('COMPLETO', datos)).toBeNull();
  });

  it('mensajeYaHecho', () => {
    expect(mensajeYaHecho('Laura Gómez Ríos')).toBe(
      'Laura Gómez Ríos ya hizo el check-in.',
    );
  });
});
