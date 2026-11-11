import { CRITERIOS_VACIOS, CriteriosBusqueda } from '../modelos/busqueda';
import {
  estadoDeUrl,
  fechaVueloAIso,
  paramsDeRegreso,
  parametrosDeApi,
  parametrosDeUrl,
} from './criterios-url';

const ID_A = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_B = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

const leer = (consulta: Record<string, string>) => ({ get: (n: string) => consulta[n] ?? null });

describe('criterios-url', () => {
  it('una URL vacía da los criterios por defecto', () => {
    const estado = estadoDeUrl(leer({}));
    expect(estado.criterios).toEqual(CRITERIOS_VACIOS);
    expect(estado.orden).toBe('SALIDA');
    expect(estado.pagina).toBe(1);
    expect(estado.regreso).toBeNull();
  });

  it('ida y vuelta: URL a criterios y de nuevo a URL', () => {
    const criterios: CriteriosBusqueda = {
      origen: ID_A,
      destino: ID_B,
      fechaDesde: '2026-11-20',
      fechaHasta: '2026-11-25',
      horaDesde: '06:00',
      horaHasta: '12:30',
      precioMaximo: 500000,
      clase: 'PRIMERA',
      tipo: 'INTERNACIONAL',
      duracionMaxima: 3,
      pasajeros: 2,
      codigo: 1009,
    };
    const consulta = parametrosDeUrl(criterios, 'PRECIO_DESC', 3, '1005');
    expect(consulta).toEqual({
      origen: ID_A,
      destino: ID_B,
      fechaDesde: '2026-11-20',
      fechaHasta: '2026-11-25',
      horaDesde: '06:00',
      horaHasta: '12:30',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      tipo: 'INTERNACIONAL',
      duracionMaxima: '3',
      pasajeros: '2',
      codigo: '1009',
      orden: 'PRECIO_DESC',
      pagina: '3',
      regreso: '1005',
    });
    expect(estadoDeUrl(leer(consulta))).toEqual({
      criterios,
      orden: 'PRECIO_DESC',
      pagina: 3,
      regreso: '1005',
    });
  });

  it('no escribe los valores por defecto (1 pasajero, orden por salida, página 1)', () => {
    expect(parametrosDeUrl(CRITERIOS_VACIOS, 'SALIDA', 1)).toEqual({});
  });

  it('descarta los valores que la API rechazaría', () => {
    const estado = estadoDeUrl(
      leer({
        origen: 'no-es-uuid',
        destino: '123',
        fechaDesde: '2026-02-31',
        fechaHasta: '20/11/2026',
        horaDesde: '24:00',
        horaHasta: '9:5',
        precioMaximo: '0',
        clase: 'BUSINESS',
        tipo: 'LOCAL',
        duracionMaxima: '25',
        pasajeros: '6',
        codigo: 'abc',
        orden: 'PRECIO',
        pagina: '0',
      }),
    );
    expect(estado.criterios).toEqual(CRITERIOS_VACIOS);
    expect(estado.orden).toBe('SALIDA');
    expect(estado.pagina).toBe(1);
  });

  it('los límites válidos se conservan', () => {
    const { criterios } = estadoDeUrl(
      leer({
        precioMaximo: '99999999',
        duracionMaxima: '24',
        pasajeros: '5',
        codigo: '999999999',
        horaDesde: '00:00',
        horaHasta: '23:59',
      }),
    );
    expect(criterios.precioMaximo).toBe(99999999);
    expect(criterios.duracionMaxima).toBe(24);
    expect(criterios.pasajeros).toBe(5);
    expect(criterios.codigo).toBe(999999999);
    expect(criterios.horaDesde).toBe('00:00');
    expect(criterios.horaHasta).toBe('23:59');
  });

  it('descarta la fecha o la hora final si quedan antes de la inicial', () => {
    const { criterios } = estadoDeUrl(
      leer({
        fechaDesde: '2026-11-20',
        fechaHasta: '2026-11-19',
        horaDesde: '12:00',
        horaHasta: '11:59',
      }),
    );
    expect(criterios.fechaDesde).toBe('2026-11-20');
    expect(criterios.fechaHasta).toBe('');
    expect(criterios.horaDesde).toBe('12:00');
    expect(criterios.horaHasta).toBe('');
  });

  it('el regreso se conserva tal cual, incluso si no es un número', () => {
    expect(estadoDeUrl(leer({ regreso: 'xyz' })).regreso).toBe('xyz');
    expect(estadoDeUrl(leer({ regreso: '' })).regreso).toBeNull();
  });

  it('parametrosDeApi no manda regreso, ni valores por defecto', () => {
    const criterios = { ...CRITERIOS_VACIOS, origen: ID_A, pasajeros: 1 };
    expect(parametrosDeApi(criterios, 'PRECIO_ASC', 2)).toEqual({
      origen: ID_A,
      orden: 'PRECIO_ASC',
      pagina: '2',
    });
  });

  it('paramsDeRegreso quita código, fechas, origen y destino y conserva el resto (B3.1)', () => {
    const criterios: CriteriosBusqueda = {
      origen: ID_A,
      destino: ID_B,
      fechaDesde: '2026-11-20',
      fechaHasta: '2026-11-25',
      horaDesde: '',
      horaHasta: '',
      precioMaximo: 800000,
      clase: 'PRIMERA',
      tipo: null,
      duracionMaxima: null,
      pasajeros: 2,
      codigo: 1005,
    };
    expect(paramsDeRegreso(criterios, 1005)).toEqual({
      precioMaximo: '800000',
      clase: 'PRIMERA',
      pasajeros: '2',
      regreso: '1005',
    });
  });

  it('paramsDeRegreso desde la ficha: solo el regreso', () => {
    expect(paramsDeRegreso(CRITERIOS_VACIOS, 1009)).toEqual({ regreso: '1009' });
  });

  it('fechaVueloAIso convierte dd/MM/aaaa a AAAA-MM-DD', () => {
    expect(fechaVueloAIso('13/11/2026')).toBe('2026-11-13');
    expect(fechaVueloAIso('31/02/2026')).toBe('');
    expect(fechaVueloAIso('2026-11-13')).toBe('');
  });
});
