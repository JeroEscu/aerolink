import { convertToParamMap } from '@angular/router';
import { CRITERIOS_VACIOS, EstadoIdaYVuelta } from '../modelos/busqueda';
import {
  busquedaCompleta,
  consultaIda,
  consultaIdaElegida,
  consultaRegreso,
  consultaRegresoElegido,
  esBusquedaIdaYVuelta,
  esModoIdaYVuelta,
  estadoIdaYVuelta,
  parametrosIdaYVuelta,
  parametrosInicio,
  pasoDe,
} from './ida-y-vuelta-url';

const ID_BOG = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_MED = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

const leer = (p: Record<string, string>) => estadoIdaYVuelta(convertToParamMap(p));

const BASE: EstadoIdaYVuelta = {
  criterios: { ...CRITERIOS_VACIOS, origen: ID_BOG, destino: ID_MED, pasajeros: 2 },
  fechaIda: '2026-12-01',
  fechaRegreso: '2026-12-05',
  orden: 'SALIDA',
  pagina: 1,
  ida: null,
  vuelta: null,
};

describe('estadoIdaYVuelta (URL a estado)', () => {
  it('lee la ruta, las fechas, los pasajeros, los filtros, el orden, la página y los vuelos', () => {
    const e = leer({
      viaje: 'IDA_Y_VUELTA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      pasajeros: '2',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      orden: 'PRECIO_ASC',
      pagina: '3',
      ida: '101',
      vuelta: '202',
    });
    expect(e).toEqual({
      criterios: {
        ...CRITERIOS_VACIOS,
        origen: ID_BOG,
        destino: ID_MED,
        pasajeros: 2,
        precioMaximo: 500000,
        clase: 'PRIMERA',
      },
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      orden: 'PRECIO_ASC',
      pagina: 3,
      ida: 101,
      vuelta: 202,
    });
  });

  it('descarta valores no válidos y no usa fechaDesde, fechaHasta, codigo ni regreso', () => {
    const e = leer({
      viaje: 'IDA_Y_VUELTA',
      origen: 'no-es-uuid',
      fechaIda: '2026-02-31',
      fechaRegreso: 'mañana',
      pasajeros: '9',
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-02',
      codigo: '1005',
      regreso: '1005',
      ida: 'abc',
      pagina: '0',
    });
    expect(e.criterios).toEqual(CRITERIOS_VACIOS);
    expect(e.fechaIda).toBe('');
    expect(e.fechaRegreso).toBe('');
    expect(e.pagina).toBe(1);
    expect(e.ida).toBeNull();
  });

  it('vuelta sin ida se descarta', () => {
    const e = leer({ viaje: 'IDA_Y_VUELTA', vuelta: '202' });
    expect(e.ida).toBeNull();
    expect(e.vuelta).toBeNull();
  });

  it('esModoIdaYVuelta solo con viaje=IDA_Y_VUELTA', () => {
    expect(esModoIdaYVuelta(convertToParamMap({ viaje: 'IDA_Y_VUELTA' }))).toBe(true);
    expect(esModoIdaYVuelta(convertToParamMap({ viaje: 'otro' }))).toBe(false);
    expect(esModoIdaYVuelta(convertToParamMap({}))).toBe(false);
  });
});

describe('pasoDe y busquedaCompleta', () => {
  it('sin ida es el paso 1; con ida, el 2; con ida y vuelta, el resumen', () => {
    expect(pasoDe(BASE)).toBe('IDA');
    expect(pasoDe({ ...BASE, ida: 101 })).toBe('REGRESO');
    expect(pasoDe({ ...BASE, ida: 101, vuelta: 202 })).toBe('RESUMEN');
  });

  it('está completa con las dos fechas y el regreso no anterior a la ida', () => {
    expect(busquedaCompleta(BASE)).toBe(true);
    expect(busquedaCompleta({ ...BASE, fechaRegreso: BASE.fechaIda })).toBe(true);
    expect(busquedaCompleta({ ...BASE, fechaIda: '' })).toBe(false);
    expect(busquedaCompleta({ ...BASE, fechaRegreso: '' })).toBe(false);
    expect(busquedaCompleta({ ...BASE, fechaRegreso: '2026-11-30' })).toBe(false);
  });
});

describe('parametrosIdaYVuelta (estado a URL)', () => {
  it('solo escribe lo que difiere de los valores por defecto', () => {
    expect(parametrosIdaYVuelta(BASE)).toEqual({
      viaje: 'IDA_Y_VUELTA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      pasajeros: '2',
    });
  });

  it('incluye filtros, orden, página y vuelos elegidos', () => {
    const p = parametrosIdaYVuelta({
      ...BASE,
      criterios: { ...BASE.criterios, tipo: 'NACIONAL', duracionMaxima: 3, horaDesde: '06:00' },
      orden: 'PRECIO_DESC',
      pagina: 2,
      ida: 101,
      vuelta: 202,
    });
    expect(p).toMatchObject({
      tipo: 'NACIONAL',
      duracionMaxima: '3',
      horaDesde: '06:00',
      orden: 'PRECIO_DESC',
      pagina: '2',
      ida: '101',
      vuelta: '202',
    });
  });

  it('nunca escribe codigo, fechaDesde ni fechaHasta', () => {
    const p = parametrosIdaYVuelta({
      ...BASE,
      criterios: {
        ...BASE.criterios,
        codigo: 5,
        fechaDesde: '2026-12-01',
        fechaHasta: '2026-12-02',
      },
    });
    expect(p['codigo']).toBeUndefined();
    expect(p['fechaDesde']).toBeUndefined();
    expect(p['fechaHasta']).toBeUndefined();
  });

  it('estado a URL y de vuelta a estado da lo mismo', () => {
    const e: EstadoIdaYVuelta = { ...BASE, pagina: 4, ida: 101, orden: 'PRECIO_ASC' };
    expect(leer(parametrosIdaYVuelta(e))).toEqual(e);
  });
});

describe('consultas a GET /api/vuelos', () => {
  const FILTROS = {
    ...BASE.criterios,
    horaDesde: '06:00',
    precioMaximo: 500000,
    clase: 'PRIMERA' as const,
  };

  it('consultaIda: día de ida, tipoViaje, fechaRegreso, ruta, pasajeros, filtros, orden y página', () => {
    expect(consultaIda({ ...BASE, criterios: FILTROS, orden: 'PRECIO_ASC', pagina: 2 })).toEqual({
      tipoViaje: 'IDA_Y_VUELTA',
      fechaRegreso: '2026-12-05',
      origen: ID_BOG,
      destino: ID_MED,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      pasajeros: '2',
      horaDesde: '06:00',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      orden: 'PRECIO_ASC',
      pagina: '2',
    });
  });

  it('consultaIdaElegida: sin filtros ni orden ni página, con codigo y tamano=1', () => {
    expect(
      consultaIdaElegida({ ...BASE, criterios: FILTROS, orden: 'PRECIO_ASC', pagina: 3, ida: 101 }),
    ).toEqual({
      tipoViaje: 'IDA_Y_VUELTA',
      fechaRegreso: '2026-12-05',
      origen: ID_BOG,
      destino: ID_MED,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      pasajeros: '2',
      codigo: '101',
      tamano: '1',
    });
  });

  it('consultaRegreso: regresoDe, día de regreso, pasajeros, filtros, orden y página; sin ruta ni tipoViaje', () => {
    const p = consultaRegreso({
      ...BASE,
      criterios: FILTROS,
      orden: 'PRECIO_DESC',
      pagina: 2,
      ida: 101,
    });
    expect(p).toEqual({
      regresoDe: '101',
      fechaDesde: '2026-12-05',
      fechaHasta: '2026-12-05',
      pasajeros: '2',
      horaDesde: '06:00',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      orden: 'PRECIO_DESC',
      pagina: '2',
    });
    expect(p['origen']).toBeUndefined();
    expect(p['destino']).toBeUndefined();
    expect(p['tipoViaje']).toBeUndefined();
  });

  it('consultaRegresoElegido: regresoDe, día de regreso, pasajeros, codigo y tamano=1', () => {
    expect(
      consultaRegresoElegido({ ...BASE, criterios: FILTROS, ida: 101, vuelta: 202, pagina: 4 }),
    ).toEqual({
      regresoDe: '101',
      fechaDesde: '2026-12-05',
      fechaHasta: '2026-12-05',
      pasajeros: '2',
      codigo: '202',
      tamano: '1',
    });
  });

  it('con un solo pasajero no envía pasajeros', () => {
    const e = { ...BASE, criterios: { ...BASE.criterios, pasajeros: 1 } };
    expect(consultaIda(e)['pasajeros']).toBeUndefined();
  });

  it('pedir el regreso sin ida, o el resumen sin vuelta, es un error de programación', () => {
    expect(() => consultaRegreso(BASE)).toThrow();
    expect(() => consultaIdaElegida(BASE)).toThrow();
    expect(() => consultaRegresoElegido({ ...BASE, ida: 101 })).toThrow();
  });
});

describe('parametrosInicio («Modificar búsqueda»)', () => {
  it('lleva ruta, fechas y pasajeros; no filtros ni vuelos elegidos', () => {
    expect(
      parametrosInicio({
        ...BASE,
        criterios: { ...BASE.criterios, clase: 'PRIMERA' },
        ida: 101,
        vuelta: 202,
        orden: 'PRECIO_ASC',
        pagina: 3,
      }),
    ).toEqual({
      viaje: 'IDA_Y_VUELTA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      pasajeros: '2',
    });
  });

  it('con «Cualquier origen» y un pasajero solo lleva el tipo y las fechas', () => {
    expect(parametrosInicio({ ...BASE, criterios: { ...CRITERIOS_VACIOS } })).toEqual({
      viaje: 'IDA_Y_VUELTA',
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
    });
  });
});

describe('esBusquedaIdaYVuelta (la ficha)', () => {
  it('es cierto para /vuelos con viaje=IDA_Y_VUELTA', () => {
    expect(esBusquedaIdaYVuelta('/vuelos?viaje=IDA_Y_VUELTA&ida=101')).toBe(true);
  });

  it('es falso para solo ida, otras rutas, valores raros y URL externas', () => {
    expect(esBusquedaIdaYVuelta('/vuelos?clase=PRIMERA')).toBe(false);
    expect(esBusquedaIdaYVuelta('/vuelos')).toBe(false);
    expect(esBusquedaIdaYVuelta('/noticias?viaje=IDA_Y_VUELTA')).toBe(false);
    expect(esBusquedaIdaYVuelta('//otro.com/vuelos?viaje=IDA_Y_VUELTA')).toBe(false);
    expect(esBusquedaIdaYVuelta('https://otro.com/vuelos?viaje=IDA_Y_VUELTA')).toBe(false);
    expect(esBusquedaIdaYVuelta(undefined)).toBe(false);
    expect(esBusquedaIdaYVuelta(42)).toBe(false);
  });
});
