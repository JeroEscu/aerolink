import { Clase } from '../common/enums/clase.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import {
  ANTICIPACION_MINIMA_HORAS,
  APERTURA_CHECKIN_HORAS,
  CAPACIDAD,
  CUPOS_POR_CLASE,
  HORIZONTE_MAXIMO_DIAS,
  MINUTOS_DESPEGUE_ATERRIZAJE,
  NOTICIA_AVISO_DIAS,
  PERIODO_TAREA_REALIZADO_MINUTOS,
  RADIO_TIERRA_KM,
  REDONDEO_DURACION_MINUTOS,
  ULTIMA_SILLA_PRIMERA,
  VELOCIDAD_KMH,
  VENTANA_ENTRE_VUELOS_MINUTOS,
  VISIBILIDAD_HORAS,
} from './constantes-vuelos';

describe('constantes de vuelos', () => {
  it('capacidades y cupos por clase (M7)', () => {
    expect(CAPACIDAD).toEqual({ NACIONAL: 150, INTERNACIONAL: 250 });
    expect(CUPOS_POR_CLASE.NACIONAL).toEqual({ PRIMERA: 25, ECONOMICA: 125 });
    expect(CUPOS_POR_CLASE.INTERNACIONAL).toEqual({
      PRIMERA: 50,
      ECONOMICA: 200,
    });
    expect(ULTIMA_SILLA_PRIMERA).toEqual({ NACIONAL: 25, INTERNACIONAL: 50 });
  });

  it('los cupos por clase suman la capacidad', () => {
    for (const tipo of Object.values(TipoVuelo)) {
      expect(
        CUPOS_POR_CLASE[tipo][Clase.PRIMERA] +
          CUPOS_POR_CLASE[tipo][Clase.ECONOMICA],
      ).toBe(CAPACIDAD[tipo]);
      expect(CUPOS_POR_CLASE[tipo][Clase.PRIMERA]).toBe(
        ULTIMA_SILLA_PRIMERA[tipo],
      );
    }
  });

  it('duración (M3)', () => {
    expect(RADIO_TIERRA_KM).toBe(6371);
    expect(VELOCIDAD_KMH).toBe(800);
    expect(MINUTOS_DESPEGUE_ATERRIZAJE).toBe(30);
    expect(REDONDEO_DURACION_MINUTOS).toBe(5);
  });

  it('umbrales de tiempo (V2, V4, U2, RF-49)', () => {
    expect(ANTICIPACION_MINIMA_HORAS).toEqual({
      NACIONAL: 3,
      INTERNACIONAL: 6,
    });
    expect(VENTANA_ENTRE_VUELOS_MINUTOS).toBe(30);
    expect(HORIZONTE_MAXIMO_DIAS).toBe(365);
    expect(VISIBILIDAD_HORAS).toEqual({ NACIONAL: 1, INTERNACIONAL: 3 });
    expect(PERIODO_TAREA_REALIZADO_MINUTOS).toBe(5);
    expect(APERTURA_CHECKIN_HORAS).toBe(24);
  });

  it('vigencia de los avisos de cancelación (NT2, DB6)', () => {
    expect(NOTICIA_AVISO_DIAS).toBe(30);
  });
});
