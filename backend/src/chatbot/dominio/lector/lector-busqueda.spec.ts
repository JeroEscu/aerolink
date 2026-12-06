import type { CiudadChatbot } from '../atajo';
import {
  AHORA_JUEVES,
  CASOS_ATAJO,
  CASOS_PROXIMO_DIA,
  CASOS_CHOQUES,
  CASOS_FECHAS,
  CASOS_FILTROS,
  CASOS_HORAS,
  CASOS_INTENCION,
  CASOS_PRECIO,
  CASOS_RUTA,
  CIUDADES_CASOS,
  TODOS_LOS_CASOS,
  type CasoLectura,
  type EsperadoLectura,
} from './lector-busqueda.casos';
import { debeBuscar, leerBusqueda, type Lectura } from './lector-busqueda';

const CIUDADES: CiudadChatbot[] = CIUDADES_CASOS.map((nombre, i) => ({
  id: `id-${i}`,
  nombre,
}));

function aplanar(lectura: Lectura): EsperadoLectura {
  const { fechas } = lectura;
  return {
    busca: debeBuscar(lectura),
    origen: lectura.ruta.origen?.nombre,
    destino: lectura.ruta.destino?.nombre,
    fechas: !fechas
      ? undefined
      : 'motivo' in fechas
        ? fechas.motivo
        : fechas.desde === fechas.hasta
          ? fechas.desde
          : `${fechas.desde}..${fechas.hasta}`,
    horaDesde: lectura.horaDesde,
    horaHasta: lectura.horaHasta,
    precioMinimo: lectura.precioMinimo,
    precioMaximo: lectura.precioMaximo,
    duracionMaxima: lectura.duracionMaxima,
    codigo: lectura.codigo,
    clase: lectura.clase,
    tipo: lectura.tipo,
    barato: lectura.barato ? true : undefined,
    idaYVuelta: lectura.idaYVuelta ? true : undefined,
  };
}

function correr(grupo: string, casos: readonly CasoLectura[]) {
  describe(grupo, () => {
    it.each(
      casos.map((c) => [c.texto, c.ahora?.toISOString() ?? '', c] as const),
    )('%j %s', (_texto, _ahora, caso) => {
      const { texto, ahora, ...esperado } = caso;
      const lectura = leerBusqueda(texto, CIUDADES, ahora ?? AHORA_JUEVES);
      expect(aplanar(lectura)).toEqual(esperado);
    });
  });
}

describe('leerBusqueda: tabla de casos', () => {
  correr('intención', CASOS_INTENCION);
  correr('ruta', CASOS_RUTA);
  correr('fechas y rangos', CASOS_FECHAS);
  correr('hora y franjas', CASOS_HORAS);
  correr('precio', CASOS_PRECIO);
  correr('clase, tipo, duración, código e ida y vuelta', CASOS_FILTROS);
  correr('choques', CASOS_CHOQUES);
  correr('frases del antiguo atajo', CASOS_ATAJO);
  correr('próximo día de la semana', CASOS_PROXIMO_DIA);

  it('no repite frases dentro de una misma fecha', () => {
    const claves = TODOS_LOS_CASOS.map(
      (c) => `${c.texto}|${c.ahora?.toISOString() ?? ''}`,
    );
    expect(new Set(claves).size).toBe(claves.length);
  });
});

describe('leerBusqueda: banderas', () => {
  it('«vuelos a Madrid» tiene intención y datos', () => {
    const lectura = leerBusqueda('vuelos a Madrid', CIUDADES, AHORA_JUEVES);
    expect(lectura).toMatchObject({ intencion: true, datos: true });
  });

  it('«quiero vuelos a Narnia» tiene intención pero ningún dato', () => {
    const lectura = leerBusqueda('quiero vuelos a Narnia', CIUDADES);
    expect(lectura).toMatchObject({ intencion: true, datos: false });
    expect(debeBuscar(lectura)).toBe(false);
  });

  it('una fecha que no sirve cuenta como dato, para poder decirlo', () => {
    const lectura = leerBusqueda('vuelos el 1/12/2026', CIUDADES, AHORA_JUEVES);
    expect(lectura.datos).toBe(true);
    expect(lectura.fechas).toMatchObject({ motivo: 'PASADA' });
  });

  it('«Madrid» solo no tiene intención ni datos', () => {
    expect(leerBusqueda('Madrid', CIUDADES)).toMatchObject({
      intencion: false,
      datos: false,
    });
  });

  it('origen y destino iguales llegan tal cual', () => {
    const lectura = leerBusqueda('de Pereira a Pereira', CIUDADES);
    expect(lectura.ruta.origen).toBe(lectura.ruta.destino);
  });

  it('el texto en mayúsculas, con tildes y signos da lo mismo', () => {
    const a = leerBusqueda(
      '¡¡VUELOS a Bogotá, MAÑANA!!',
      CIUDADES,
      AHORA_JUEVES,
    );
    const b = leerBusqueda('vuelos a bogota manana', CIUDADES, AHORA_JUEVES);
    expect(a).toEqual(b);
  });
});
