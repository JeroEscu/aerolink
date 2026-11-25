import { CRITERIOS_VACIOS, CriteriosBusqueda } from '../modelos/busqueda';
import { estadoDeUrl, fechaVueloAIso, parametrosDeApi, parametrosDeUrl } from './criterios-url';

const ID_A = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_B = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

const leer = (consulta: Record<string, string>) => ({ get: (n: string) => consulta[n] ?? null });

describe('criterios-url', () => {
  it('una URL vacía da los criterios por defecto', () => {
    const estado = estadoDeUrl(leer({}));
    expect(estado.criterios).toEqual(CRITERIOS_VACIOS);
    expect(estado.orden).toBe('SALIDA');
    expect(estado.pagina).toBe(1);
  });

  it('URL a criterios y de nuevo a URL', () => {
    const criterios: CriteriosBusqueda = {
      origen: ID_A,
      destino: ID_B,
      fechaDesde: '2026-11-20',
      fechaHasta: '2026-11-25',
      horaDesde: '06:00',
      horaHasta: '12:30',
      precioMinimo: 100000,
      precioMaximo: 500000,
      clase: 'PRIMERA',
      tipo: 'INTERNACIONAL',
      duracionMaxima: 3,
      pasajeros: 2,
      codigo: 1009,
    };
    const consulta = parametrosDeUrl(criterios, 'PRECIO_DESC', 3);
    expect(consulta).toEqual({
      origen: ID_A,
      destino: ID_B,
      fechaDesde: '2026-11-20',
      fechaHasta: '2026-11-25',
      horaDesde: '06:00',
      horaHasta: '12:30',
      precioMinimo: '100000',
      precioMaximo: '500000',
      clase: 'PRIMERA',
      tipo: 'INTERNACIONAL',
      duracionMaxima: '3',
      pasajeros: '2',
      codigo: '1009',
      orden: 'PRECIO_DESC',
      pagina: '3',
    });
    expect(estadoDeUrl(leer(consulta))).toEqual({
      criterios,
      orden: 'PRECIO_DESC',
      pagina: 3,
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
        precioMinimo: 'abc',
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

  it('un precioMinimo de 0 o con decimales se descarta', () => {
    expect(estadoDeUrl(leer({ precioMinimo: '0' })).criterios.precioMinimo).toBeNull();
    expect(estadoDeUrl(leer({ precioMinimo: '10.5' })).criterios.precioMinimo).toBeNull();
    expect(estadoDeUrl(leer({ precioMinimo: '100000000' })).criterios.precioMinimo).toBeNull();
  });

  it('los límites válidos se conservan', () => {
    const { criterios } = estadoDeUrl(
      leer({
        precioMinimo: '99999999',
        precioMaximo: '99999999',
        duracionMaxima: '24',
        pasajeros: '5',
        codigo: '999999999',
        horaDesde: '00:00',
        horaHasta: '23:59',
      }),
    );
    expect(criterios.precioMinimo).toBe(99999999);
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

  it('?regreso= ya no es un criterio: se ignora (U15)', () => {
    const estado = estadoDeUrl(leer({ regreso: '1005', pasajeros: '2' }));
    expect(estado).toEqual({
      criterios: { ...CRITERIOS_VACIOS, pasajeros: 2 },
      orden: 'SALIDA',
      pagina: 1,
    });
    expect('regreso' in estado).toBe(false);
    expect(parametrosDeUrl(estado.criterios, estado.orden, estado.pagina)).toEqual({
      pasajeros: '2',
    });
  });

  it('parametrosDeApi no manda valores por defecto', () => {
    const criterios = { ...CRITERIOS_VACIOS, origen: ID_A, pasajeros: 1 };
    expect(parametrosDeApi(criterios, 'PRECIO_ASC', 2)).toEqual({
      origen: ID_A,
      orden: 'PRECIO_ASC',
      pagina: '2',
    });
  });

  it('fechaVueloAIso convierte dd/MM/aaaa a AAAA-MM-DD', () => {
    expect(fechaVueloAIso('13/11/2026')).toBe('2026-11-13');
    expect(fechaVueloAIso('31/02/2026')).toBe('');
    expect(fechaVueloAIso('2026-11-13')).toBe('');
  });
});
