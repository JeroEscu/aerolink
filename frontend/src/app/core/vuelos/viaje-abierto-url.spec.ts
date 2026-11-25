import { CRITERIOS_VACIOS, EstadoViajeAbierto, FILTROS_REGRESO_VACIOS } from '../modelos/busqueda';
import {
  conIdaElegida,
  consultaElegido,
  consultaRegresoAbierto,
  consultaRegresoAbiertoElegido,
  estadoViajeAbierto,
  hayIdaElegida,
  parametrosViajeAbierto,
  pasoAbierto,
  sinIdaElegida,
} from './viaje-abierto-url';

const ID_A = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

const leer = (consulta: Record<string, string>) => ({ get: (n: string) => consulta[n] ?? null });
const desde = (consulta: Record<string, string>) => estadoViajeAbierto(leer(consulta));

const LISTA: EstadoViajeAbierto = {
  criterios: {
    ...CRITERIOS_VACIOS,
    origen: ID_A,
    fechaDesde: '2026-12-01',
    fechaHasta: '2026-12-10',
    horaDesde: '06:00',
    precioMinimo: 100000,
    precioMaximo: 500000,
    clase: 'PRIMERA',
    tipo: 'NACIONAL',
    duracionMaxima: 3,
    pasajeros: 2,
    codigo: 1009,
  },
  orden: 'PRECIO_ASC',
  pagina: 3,
  ida: null,
  filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
  ordenRegreso: 'SALIDA',
  paginaRegreso: 1,
  vuelta: null,
  soloIda: false,
};

describe('estadoViajeAbierto (URL a estado)', () => {
  it('sin ida es la lista de la 010 y no lee r*, vuelta ni soloIda', () => {
    const e = desde({
      origen: ID_A,
      orden: 'PRECIO_ASC',
      pagina: '3',
      rClase: 'PRIMERA',
      rPagina: '2',
      vuelta: '202',
      soloIda: '1',
    });
    expect(e.criterios).toEqual({ ...CRITERIOS_VACIOS, origen: ID_A });
    expect(e.orden).toBe('PRECIO_ASC');
    expect(e.pagina).toBe(3);
    expect(e.ida).toBeNull();
    expect(e.vuelta).toBeNull();
    expect(e.soloIda).toBe(false);
    expect(e.filtrosRegreso).toEqual(FILTROS_REGRESO_VACIOS);
    expect(e.paginaRegreso).toBe(1);
  });

  it('con ida lee los filtros del regreso (r*), su orden y su página', () => {
    const e = desde({
      pasajeros: '2',
      ida: '101',
      rHoraDesde: '08:00',
      rHoraHasta: '20:00',
      rPrecioMinimo: '50000',
      rPrecioMaximo: '400000',
      rClase: 'ECONOMICA',
      rDuracionMaxima: '2',
      rOrden: 'PRECIO_DESC',
      rPagina: '4',
    });
    expect(e.ida).toBe(101);
    expect(e.filtrosRegreso).toEqual({
      horaDesde: '08:00',
      horaHasta: '20:00',
      precioMinimo: 50000,
      precioMaximo: 400000,
      clase: 'ECONOMICA',
      duracionMaxima: 2,
    });
    expect(e.ordenRegreso).toBe('PRECIO_DESC');
    expect(e.paginaRegreso).toBe(4);
    // Los r* no mezclan con los criterios de la lista.
    expect(e.criterios.precioMinimo).toBeNull();
    expect(e.criterios.precioMaximo).toBeNull();
    expect(e.criterios.clase).toBeNull();
  });

  it('descarta lo inválido de ida y de r*', () => {
    const e = desde({
      ida: '101',
      rHoraDesde: '25:00',
      rPrecioMaximo: 'x',
      rClase: 'LUJO',
      rDuracionMaxima: '99',
      rOrden: 'AZAR',
      rPagina: '0',
    });
    expect(e.filtrosRegreso).toEqual(FILTROS_REGRESO_VACIOS);
    expect(e.ordenRegreso).toBe('SALIDA');
    expect(e.paginaRegreso).toBe(1);
    expect(desde({ ida: 'abc' }).ida).toBeNull();
  });

  it('vuelta y soloIda sin ida no cuentan; con vuelta, soloIda se ignora; ?regreso= no se lee', () => {
    expect(desde({ vuelta: '202' }).vuelta).toBeNull();
    expect(desde({ soloIda: '1' }).soloIda).toBe(false);
    expect(desde({ ida: '101', soloIda: '1' }).soloIda).toBe(true);
    expect(desde({ ida: '101', soloIda: '0' }).soloIda).toBe(false);
    const ambos = desde({ ida: '101', vuelta: '202', soloIda: '1' });
    expect(ambos.vuelta).toBe(202);
    expect(ambos.soloIda).toBe(false);
    const viejo = desde({ regreso: '101', pasajeros: '2' });
    expect(viejo.ida).toBeNull();
    expect(viejo.criterios).toEqual({ ...CRITERIOS_VACIOS, pasajeros: 2 });
  });

  it('hayIdaElegida solo con una ida válida', () => {
    expect(hayIdaElegida(leer({ ida: '101' }))).toBe(true);
    expect(hayIdaElegida(leer({ ida: 'x' }))).toBe(false);
    expect(hayIdaElegida(leer({}))).toBe(false);
  });
});

describe('pasoAbierto', () => {
  it('lista sin ida; regreso con ida; resumen con soloIda o con vuelta', () => {
    expect(pasoAbierto(LISTA)).toBe('LISTA');
    expect(pasoAbierto({ ...LISTA, ida: 101 })).toBe('REGRESO');
    expect(pasoAbierto({ ...LISTA, ida: 101, soloIda: true })).toBe('RESUMEN');
    expect(pasoAbierto({ ...LISTA, ida: 101, vuelta: 202 })).toBe('RESUMEN');
  });

  it('administrador y root (no pueden elegir) siempre ven la lista', () => {
    expect(pasoAbierto({ ...LISTA, ida: 101, vuelta: 202 }, false)).toBe('LISTA');
    expect(pasoAbierto({ ...LISTA, ida: 101 }, false)).toBe('LISTA');
  });
});

describe('parametrosViajeAbierto (estado a URL)', () => {
  it('sin ida solo escribe los criterios, el orden y la página de la lista', () => {
    expect(parametrosViajeAbierto(LISTA)).toEqual({
      origen: ID_A,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-10',
      horaDesde: '06:00',
      precioMinimo: '100000',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      tipo: 'NACIONAL',
      duracionMaxima: '3',
      pasajeros: '2',
      codigo: '1009',
      orden: 'PRECIO_ASC',
      pagina: '3',
    });
  });

  it('con ida escribe ida, los r* y soloIda o vuelta', () => {
    const base = conIdaElegida(LISTA, 101);
    const p = parametrosViajeAbierto({ ...base, ordenRegreso: 'PRECIO_DESC', paginaRegreso: 2 });
    expect(p).toMatchObject({
      ida: '101',
      rHoraDesde: '06:00',
      rPrecioMinimo: '100000',
      rPrecioMaximo: '500000',
      rClase: 'PRIMERA',
      rDuracionMaxima: '3',
      rOrden: 'PRECIO_DESC',
      rPagina: '2',
    });
    expect(p['soloIda']).toBeUndefined();
    expect(parametrosViajeAbierto({ ...base, soloIda: true })['soloIda']).toBe('1');
    const conVuelta = parametrosViajeAbierto({ ...base, vuelta: 202, soloIda: true });
    expect(conVuelta['vuelta']).toBe('202');
    expect(conVuelta['soloIda']).toBeUndefined();
  });

  it('estado a URL y de vuelta a estado da lo mismo', () => {
    const e: EstadoViajeAbierto = {
      ...conIdaElegida(LISTA, 101),
      ordenRegreso: 'PRECIO_ASC',
      paginaRegreso: 3,
      vuelta: 202,
    };
    expect(desde(parametrosViajeAbierto(e))).toEqual(e);
    const solo: EstadoViajeAbierto = { ...conIdaElegida(LISTA, 101), soloIda: true };
    expect(desde(parametrosViajeAbierto(solo))).toEqual(solo);
    expect(desde(parametrosViajeAbierto(LISTA))).toEqual(LISTA);
  });
});

describe('«Elegir vuelo» y «Cambiar ida»', () => {
  it('elegir copia hora, precio, clase y duración a r* (no tipo, código ni rango) y conserva la lista', () => {
    const e = conIdaElegida({ ...LISTA, ordenRegreso: 'PRECIO_ASC', paginaRegreso: 5 }, 101);
    expect(e.ida).toBe(101);
    expect(e.filtrosRegreso).toEqual({
      horaDesde: '06:00',
      horaHasta: '',
      precioMinimo: 100000,
      precioMaximo: 500000,
      clase: 'PRIMERA',
      duracionMaxima: 3,
    });
    expect(e.ordenRegreso).toBe('SALIDA');
    expect(e.paginaRegreso).toBe(1);
    expect(e.criterios).toEqual(LISTA.criterios);
    expect(e.orden).toBe('PRECIO_ASC');
    expect(e.pagina).toBe(3);
    const p = parametrosViajeAbierto(e);
    expect(p['rCodigo']).toBeUndefined();
    expect(p['rTipo']).toBeUndefined();
    expect(p['rFechaDesde']).toBeUndefined();
  });

  it('«Cambiar ida» quita ida, r*, vuelta y soloIda, y la lista conserva sus filtros y su página', () => {
    const elegida: EstadoViajeAbierto = {
      ...conIdaElegida(LISTA, 101),
      filtrosRegreso: { ...FILTROS_REGRESO_VACIOS, clase: 'ECONOMICA' },
      paginaRegreso: 2,
      vuelta: 202,
    };
    const e = sinIdaElegida(elegida);
    expect(e).toEqual(LISTA);
    expect(parametrosViajeAbierto(e)).toEqual(parametrosViajeAbierto(LISTA));
    expect(parametrosViajeAbierto(e)['ida']).toBeUndefined();
    expect(parametrosViajeAbierto(e)['rClase']).toBeUndefined();
  });

  it('cambiar un filtro del regreso no toca los de la lista (clarificación 2)', () => {
    const e = conIdaElegida(LISTA, 101);
    const cambiado: EstadoViajeAbierto = {
      ...e,
      filtrosRegreso: { ...e.filtrosRegreso, clase: null, precioMaximo: 100 },
    };
    expect(sinIdaElegida(cambiado).criterios).toEqual(LISTA.criterios);
  });
});

describe('consultas a GET /api/vuelos', () => {
  const elegida = { ...conIdaElegida(LISTA, 101), vuelta: 202 };

  it('consultaElegido: solo elegido y los pasajeros', () => {
    expect(consultaElegido(elegida)).toEqual({ elegido: '101', pasajeros: '2' });
    expect(
      consultaElegido({ ...elegida, criterios: { ...elegida.criterios, pasajeros: 1 } }),
    ).toEqual({ elegido: '101' });
  });

  it('consultaRegresoAbierto: regresoDe sin fechas ni ruta, pasajeros, filtros r*, orden y página del regreso', () => {
    const p = consultaRegresoAbierto({
      ...elegida,
      ordenRegreso: 'PRECIO_DESC',
      paginaRegreso: 2,
    });
    expect(p).toEqual({
      regresoDe: '101',
      pasajeros: '2',
      horaDesde: '06:00',
      precioMinimo: '100000',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      duracionMaxima: '3',
      orden: 'PRECIO_DESC',
      pagina: '2',
    });
    for (const clave of ['origen', 'destino', 'fechaDesde', 'fechaHasta', 'tipo', 'codigo']) {
      expect(p[clave]).toBeUndefined();
    }
  });

  it('consultaRegresoAbiertoElegido: regresoDe, codigo, pasajeros y tamano=1', () => {
    expect(consultaRegresoAbiertoElegido(elegida)).toEqual({
      regresoDe: '101',
      codigo: '202',
      pasajeros: '2',
      tamano: '1',
    });
  });

  it('pedir el regreso sin ida, o el elegido sin vuelta, es un error de programación', () => {
    expect(() => consultaElegido(LISTA)).toThrow();
    expect(() => consultaRegresoAbierto(LISTA)).toThrow();
    expect(() => consultaRegresoAbiertoElegido({ ...elegida, vuelta: null })).toThrow();
  });
});
