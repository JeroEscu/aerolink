import { convertToParamMap } from '@angular/router';
import { CRITERIOS_VACIOS, EstadoModoViaje, FILTROS_REGRESO_VACIOS } from '../modelos/busqueda';
import {
  busquedaCompleta,
  consultaIdaElegida,
  consultaLista,
  consultaRegreso,
  consultaRegresoElegido,
  esModoViaje,
  estadoModoViaje,
  filtrosDeLista,
  parametrosInicio,
  parametrosModoViaje,
  parametrosOtrasFechas,
  pasoDe,
  tipoViajeDe,
} from './modo-viaje-url';

const ID_BOG = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_MED = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

const leer = (p: Record<string, string>) => estadoModoViaje(convertToParamMap(p));

const BASE: EstadoModoViaje = {
  tipoViaje: 'IDA_Y_VUELTA',
  criterios: { ...CRITERIOS_VACIOS, origen: ID_BOG, destino: ID_MED, pasajeros: 2 },
  fechaIda: '2026-12-01',
  fechaRegreso: '2026-12-05',
  orden: 'SALIDA',
  pagina: 1,
  ida: null,
  vuelta: null,
  filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
};

const SOLO_IDA: EstadoModoViaje = { ...BASE, tipoViaje: 'SOLO_IDA', fechaRegreso: '' };

describe('estadoModoViaje (URL a estado)', () => {
  it('ida y vuelta: lee el tipo, la ruta, las fechas, los pasajeros, los filtros, el orden, la página y los vuelos', () => {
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
      tipoViaje: 'IDA_Y_VUELTA',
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
      filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
    });
  });

  it('C1: lee los filtros del regreso (r*) en ida y vuelta con ida, aparte de los de la lista', () => {
    const e = leer({
      viaje: 'IDA_Y_VUELTA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      clase: 'PRIMERA',
      ida: '101',
      rHoraDesde: '06:00',
      rHoraHasta: '12:00',
      rPrecioMaximo: '300000',
      rClase: 'ECONOMICA',
      rDuracionMaxima: '3',
    });
    expect(e.criterios.clase).toBe('PRIMERA');
    expect(e.criterios.horaDesde).toBe('');
    expect(e.filtrosRegreso).toEqual({
      horaDesde: '06:00',
      horaHasta: '12:00',
      precioMinimo: null,
      precioMaximo: 300000,
      clase: 'ECONOMICA',
      duracionMaxima: 3,
    });
  });

  it('C1: los r* se ignoran sin ida, en solo ida y si no son válidos', () => {
    const r = { rClase: 'ECONOMICA', rPrecioMaximo: '300000' };
    const doble = {
      viaje: 'IDA_Y_VUELTA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
    };
    expect(leer({ ...doble, ...r }).filtrosRegreso).toEqual(FILTROS_REGRESO_VACIOS);
    expect(leer({ ...doble, ...r, viaje: 'SOLO_IDA', ida: '101' }).filtrosRegreso).toEqual(
      FILTROS_REGRESO_VACIOS,
    );
    expect(
      leer({ ...doble, ida: '101', rClase: 'LUJO', rPrecioMaximo: '-5', rHoraDesde: '25:00' })
        .filtrosRegreso,
    ).toEqual(FILTROS_REGRESO_VACIOS);
  });

  it('solo ida: lee el tipo y la fecha; fechaRegreso y vuelta se ignoran', () => {
    const e = leer({
      viaje: 'SOLO_IDA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      pasajeros: '2',
      ida: '101',
      vuelta: '202',
    });
    expect(e).toEqual({ ...SOLO_IDA, ida: 101 });
  });

  it('descarta valores no válidos y no usa tipo, fechaDesde, fechaHasta, codigo ni regreso', () => {
    const e = leer({
      viaje: 'IDA_Y_VUELTA',
      origen: 'no-es-uuid',
      fechaIda: '2026-02-31',
      fechaRegreso: 'mañana',
      pasajeros: '9',
      tipo: 'NACIONAL',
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

  it('esModoViaje y tipoViajeDe valen con los dos tipos y con ningún otro valor', () => {
    expect(esModoViaje(convertToParamMap({ viaje: 'IDA_Y_VUELTA' }))).toBe(true);
    expect(esModoViaje(convertToParamMap({ viaje: 'SOLO_IDA' }))).toBe(true);
    expect(esModoViaje(convertToParamMap({ viaje: 'otro' }))).toBe(false);
    expect(esModoViaje(convertToParamMap({}))).toBe(false);
    expect(tipoViajeDe(convertToParamMap({ viaje: 'SOLO_IDA' }))).toBe('SOLO_IDA');
    expect(tipoViajeDe(convertToParamMap({ viaje: 'x' }))).toBeNull();
  });
});

describe('pasoDe y busquedaCompleta', () => {
  it('ida y vuelta: sin ida es la lista; con ida, el regreso; con ida y vuelta, el resumen', () => {
    expect(pasoDe(BASE)).toBe('LISTA');
    expect(pasoDe({ ...BASE, ida: 101 })).toBe('REGRESO');
    expect(pasoDe({ ...BASE, ida: 101, vuelta: 202 })).toBe('RESUMEN');
  });

  it('solo ida: sin ida es la lista; con ida, el resumen (la vuelta se ignora)', () => {
    expect(pasoDe(SOLO_IDA)).toBe('LISTA');
    expect(pasoDe({ ...SOLO_IDA, ida: 101 })).toBe('RESUMEN');
    expect(pasoDe({ ...SOLO_IDA, ida: 101, vuelta: 202 })).toBe('RESUMEN');
  });

  it('quien no puede elegir siempre ve la lista', () => {
    expect(pasoDe({ ...BASE, ida: 101, vuelta: 202 }, false)).toBe('LISTA');
    expect(pasoDe({ ...SOLO_IDA, ida: 101 }, false)).toBe('LISTA');
  });

  it('ida y vuelta está completa con ruta, las dos fechas y el regreso no anterior a la ida', () => {
    expect(busquedaCompleta(BASE)).toBe(true);
    expect(busquedaCompleta({ ...BASE, fechaRegreso: BASE.fechaIda })).toBe(true);
    expect(busquedaCompleta({ ...BASE, fechaIda: '' })).toBe(false);
    expect(busquedaCompleta({ ...BASE, fechaRegreso: '' })).toBe(false);
    expect(busquedaCompleta({ ...BASE, fechaRegreso: '2026-11-30' })).toBe(false);
  });

  it('solo ida está completa con ruta y fecha; no pide regreso', () => {
    expect(busquedaCompleta(SOLO_IDA)).toBe(true);
    expect(busquedaCompleta({ ...SOLO_IDA, fechaIda: '' })).toBe(false);
  });

  it('sin origen, sin destino o con origen igual al destino está incompleta (los dos tipos)', () => {
    for (const base of [BASE, SOLO_IDA]) {
      const con = (origen: string, destino: string) =>
        busquedaCompleta({ ...base, criterios: { ...base.criterios, origen, destino } });
      expect(con('', ID_MED)).toBe(false);
      expect(con(ID_BOG, '')).toBe(false);
      expect(con(ID_BOG, ID_BOG)).toBe(false);
      expect(con(ID_BOG, ID_MED)).toBe(true);
    }
  });
});

describe('parametrosModoViaje (estado a URL)', () => {
  it('ida y vuelta: solo escribe lo que difiere de los valores por defecto', () => {
    expect(parametrosModoViaje(BASE)).toEqual({
      viaje: 'IDA_Y_VUELTA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
      pasajeros: '2',
    });
  });

  it('solo ida: escribe el tipo y la fecha, sin regreso ni vuelta', () => {
    expect(
      parametrosModoViaje({ ...SOLO_IDA, fechaRegreso: '2026-12-05', vuelta: 202, ida: 101 }),
    ).toEqual({
      viaje: 'SOLO_IDA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      pasajeros: '2',
      ida: '101',
    });
  });

  it('incluye filtros, orden, página y vuelos elegidos', () => {
    const p = parametrosModoViaje({
      ...BASE,
      criterios: { ...BASE.criterios, duracionMaxima: 3, horaDesde: '06:00' },
      orden: 'PRECIO_DESC',
      pagina: 2,
      ida: 101,
      vuelta: 202,
    });
    expect(p).toMatchObject({
      duracionMaxima: '3',
      horaDesde: '06:00',
      orden: 'PRECIO_DESC',
      pagina: '2',
      ida: '101',
      vuelta: '202',
    });
  });

  it('C1: escribe los filtros del regreso con prefijo r solo con ida, y no los de la lista como r*', () => {
    const conFiltros: EstadoModoViaje = {
      ...BASE,
      criterios: { ...BASE.criterios, clase: 'PRIMERA' },
      filtrosRegreso: {
        horaDesde: '06:00',
        horaHasta: '',
        precioMinimo: null,
        precioMaximo: 300000,
        clase: 'ECONOMICA',
        duracionMaxima: 3,
      },
    };
    const sinIda = parametrosModoViaje(conFiltros);
    expect(sinIda['clase']).toBe('PRIMERA');
    expect(Object.keys(sinIda).some((k) => k.startsWith('r') && k !== 'regreso')).toBe(false);
    expect(parametrosModoViaje({ ...conFiltros, ida: 101 })).toMatchObject({
      clase: 'PRIMERA',
      ida: '101',
      rHoraDesde: '06:00',
      rPrecioMaximo: '300000',
      rClase: 'ECONOMICA',
      rDuracionMaxima: '3',
    });
    expect(parametrosModoViaje({ ...conFiltros, ida: 101 })['rHoraHasta']).toBeUndefined();
    expect(
      parametrosModoViaje({ ...SOLO_IDA, ida: 101, filtrosRegreso: conFiltros.filtrosRegreso })[
        'rClase'
      ],
    ).toBeUndefined();
  });

  it('nunca escribe tipo, codigo, fechaDesde ni fechaHasta', () => {
    const p = parametrosModoViaje({
      ...BASE,
      criterios: {
        ...BASE.criterios,
        tipo: 'NACIONAL',
        codigo: 5,
        fechaDesde: '2026-12-01',
        fechaHasta: '2026-12-02',
      },
    });
    expect(p['tipo']).toBeUndefined();
    expect(p['codigo']).toBeUndefined();
    expect(p['fechaDesde']).toBeUndefined();
    expect(p['fechaHasta']).toBeUndefined();
  });

  it('estado a URL y de vuelta a estado da lo mismo, con los dos tipos', () => {
    const doble: EstadoModoViaje = {
      ...BASE,
      pagina: 4,
      ida: 101,
      orden: 'PRECIO_ASC',
      filtrosRegreso: {
        ...FILTROS_REGRESO_VACIOS,
        clase: 'PRIMERA',
        precioMinimo: 100000,
        precioMaximo: 450000,
      },
    };
    expect(leer(parametrosModoViaje(doble))).toEqual(doble);
    const solo: EstadoModoViaje = { ...SOLO_IDA, pagina: 2, ida: 101 };
    expect(leer(parametrosModoViaje(solo))).toEqual(solo);
  });
});

describe('consultas a GET /api/vuelos', () => {
  const FILTROS = {
    ...BASE.criterios,
    horaDesde: '06:00',
    precioMaximo: 500000,
    clase: 'PRIMERA' as const,
  };

  it('consultaLista (ida y vuelta): día de ida, tipoViaje, fechaRegreso, ruta, pasajeros, filtros, orden y página', () => {
    expect(consultaLista({ ...BASE, criterios: FILTROS, orden: 'PRECIO_ASC', pagina: 2 })).toEqual({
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

  it('consultaLista (solo ida): tipoViaje=SOLO_IDA, día de ida, ruta, filtros y sin fechaRegreso ni tipo de vuelo', () => {
    const p = consultaLista({
      ...SOLO_IDA,
      criterios: { ...FILTROS, tipo: 'NACIONAL', codigo: 9 },
      pagina: 3,
    });
    expect(p).toEqual({
      tipoViaje: 'SOLO_IDA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      pasajeros: '2',
      horaDesde: '06:00',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      pagina: '3',
    });
  });

  it('consultaIdaElegida: sin filtros ni orden ni página, con codigo y tamano=1 (los dos tipos)', () => {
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
    expect(consultaIdaElegida({ ...SOLO_IDA, criterios: FILTROS, ida: 101 })).toEqual({
      tipoViaje: 'SOLO_IDA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      pasajeros: '2',
      codigo: '101',
      tamano: '1',
    });
  });

  it('consultaRegreso: regresoDe, día de regreso, pasajeros, filtros del regreso, orden y página; sin ruta ni tipoViaje', () => {
    const p = consultaRegreso({
      ...BASE,
      filtrosRegreso: {
        ...FILTROS_REGRESO_VACIOS,
        horaDesde: '06:00',
        precioMaximo: 500000,
        clase: 'PRIMERA',
      },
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

  it('C1: consultaRegreso ignora los filtros de la lista de ida', () => {
    const p = consultaRegreso({ ...BASE, criterios: FILTROS, ida: 101 });
    expect(p['horaDesde']).toBeUndefined();
    expect(p['precioMaximo']).toBeUndefined();
    expect(p['clase']).toBeUndefined();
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
    expect(consultaLista(e)['pasajeros']).toBeUndefined();
  });

  it('ninguna consulta lleva tipo de vuelo, ni la lista, ni la comprobación, ni el regreso', () => {
    const e = {
      ...BASE,
      criterios: { ...FILTROS, tipo: 'NACIONAL' as const },
      ida: 101,
      vuelta: 202,
    };
    for (const p of [
      consultaLista(e),
      consultaIdaElegida(e),
      consultaRegreso(e),
      consultaRegresoElegido(e),
    ]) {
      expect(p['tipo']).toBeUndefined();
    }
  });

  it('pedir el regreso sin ida, o el resumen sin vuelta, es un error de programación', () => {
    expect(() => consultaRegreso(BASE)).toThrow();
    expect(() => consultaIdaElegida(BASE)).toThrow();
    expect(() => consultaRegresoElegido({ ...BASE, ida: 101 })).toThrow();
  });
});

describe('filtrosDeLista', () => {
  it('C1: copia hora, precio, clase y duración; no tipo ni código ni la ruta', () => {
    expect(
      filtrosDeLista({
        ...CRITERIOS_VACIOS,
        origen: ID_BOG,
        horaDesde: '06:00',
        precioMinimo: 500,
        precioMaximo: 1000,
        clase: 'PRIMERA',
        tipo: 'NACIONAL',
        duracionMaxima: 2,
        codigo: 7,
      }),
    ).toEqual({
      horaDesde: '06:00',
      horaHasta: '',
      precioMinimo: 500,
      precioMaximo: 1000,
      clase: 'PRIMERA',
      duracionMaxima: 2,
    });
  });
});

describe('parametrosInicio («Modificar búsqueda»)', () => {
  it('ida y vuelta: lleva ruta, fechas y pasajeros; no filtros ni vuelos elegidos', () => {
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

  it('solo ida: lleva el tipo, la ruta, la fecha y los pasajeros', () => {
    expect(parametrosInicio({ ...SOLO_IDA, ida: 101 })).toEqual({
      viaje: 'SOLO_IDA',
      origen: ID_BOG,
      destino: ID_MED,
      fechaIda: '2026-12-01',
      pasajeros: '2',
    });
  });

  it('con un pasajero y sin ruta solo lleva el tipo y las fechas', () => {
    expect(parametrosInicio({ ...BASE, criterios: { ...CRITERIOS_VACIOS } })).toEqual({
      viaje: 'IDA_Y_VUELTA',
      fechaIda: '2026-12-01',
      fechaRegreso: '2026-12-05',
    });
  });
});

describe('parametrosOtrasFechas («Ver vuelos en otras fechas»)', () => {
  it('lleva origen, destino y pasajeros; no tipo de viaje, fechas, filtros ni vuelos', () => {
    expect(
      parametrosOtrasFechas({
        ...BASE,
        criterios: { ...BASE.criterios, clase: 'PRIMERA', horaDesde: '06:00' },
        orden: 'PRECIO_ASC',
        pagina: 2,
      }),
    ).toEqual({ origen: ID_BOG, destino: ID_MED, pasajeros: '2' });
  });

  it('con un pasajero no lleva pasajeros', () => {
    expect(
      parametrosOtrasFechas({ ...SOLO_IDA, criterios: { ...SOLO_IDA.criterios, pasajeros: 1 } }),
    ).toEqual({ origen: ID_BOG, destino: ID_MED });
  });
});
