import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { OrdenBusqueda } from '../../vuelos/dto/buscar-vuelos.dto';
import type { CiudadChatbot } from './atajo';
import {
  aBuscarVuelos,
  consultaDeLectura,
  consultaGuiada,
  criteriosVerTodos,
  describirFecha,
  describirFiltros,
  describirRuta,
  formatoFecha,
  type ConsultaChatbot,
} from './consulta-chatbot';
import { leerBusqueda } from './lector/lector-busqueda';
import { bloquesResultados, bloquesSinResultados } from './textos-busqueda';

const PEREIRA: CiudadChatbot = { id: 'id-pereira', nombre: 'Pereira' };
const MADRID: CiudadChatbot = { id: 'id-madrid', nombre: 'Madrid' };
const CALI: CiudadChatbot = { id: 'id-cali', nombre: 'Cali' };
const CIUDADES = [PEREIRA, MADRID, CALI];

/** Jueves 10/12/2026, 10:00 en Colombia. El horizonte llega al 10/12/2027. */
const AHORA = new Date('2026-12-10T15:00:00Z');

const consulta = (parcial: Partial<ConsultaChatbot> = {}): ConsultaChatbot => ({
  barato: false,
  idaYVuelta: false,
  ...parcial,
});
const leer = (texto: string) =>
  consultaDeLectura(leerBusqueda(texto, CIUDADES, AHORA));
const parrafos = (bloques: ReturnType<typeof bloquesResultados>) =>
  bloques.map((b) =>
    b.tipo === 'PARRAFO' ? b.partes.map((p) => p.texto).join('') : '',
  );

describe('formatoFecha', () => {
  it('pasa AAAA-MM-DD a dd/mm/aaaa', () => {
    expect(formatoFecha('2026-12-05')).toBe('05/12/2026');
  });
});

describe('consultaGuiada y consultaDeLectura', () => {
  it('la guiada lleva origen, destino y la fecha de un día', () => {
    expect(consultaGuiada(PEREIRA, MADRID, '2026-12-12')).toMatchObject({
      origen: PEREIRA,
      destino: MADRID,
      fechaDesde: '2026-12-12',
      fechaHasta: '2026-12-12',
    });
    expect(consultaGuiada(PEREIRA, MADRID).fechaDesde).toBeUndefined();
  });

  it('toma todo lo que leyó el lector', () => {
    expect(
      leer(
        'vuelos baratos de Pereira a Madrid del 12 al 15 de diciembre después de las 6 más de 200 mil en primera internacional máximo 5 horas',
      ),
    ).toEqual({
      origen: PEREIRA,
      destino: MADRID,
      fechaDesde: '2026-12-12',
      fechaHasta: '2026-12-15',
      horaDesde: '18:00',
      precioMinimo: 200_000,
      clase: Clase.PRIMERA,
      tipo: TipoVuelo.INTERNACIONAL,
      duracionMaxima: 5,
      barato: true,
      idaYVuelta: false,
      horaHasta: undefined,
      precioMaximo: undefined,
      codigo: undefined,
    });
  });

  it('completa origen y destino con los del paso', () => {
    const lectura = leerBusqueda('el viernes', CIUDADES, AHORA);
    expect(
      consultaDeLectura(lectura, { origen: PEREIRA, destino: MADRID }),
    ).toMatchObject({
      origen: PEREIRA,
      destino: MADRID,
      fechaDesde: '2026-12-11',
    });
  });

  it('una fecha que no sirve no llega a la consulta', () => {
    expect(leer('vuelos a Cali el 1/12/2026').fechaDesde).toBeUndefined();
  });

  it('descarta una hora final anterior a la inicial y un mínimo mayor que el máximo', () => {
    const lectura = leerBusqueda('vuelos a Cali', CIUDADES, AHORA);
    const c = consultaDeLectura({
      ...lectura,
      horaDesde: '18:00',
      horaHasta: '10:00',
      precioMinimo: 500,
      precioMaximo: 100,
    });
    expect(c.horaDesde).toBeUndefined();
    expect(c.horaHasta).toBeUndefined();
    expect(c.precioMinimo).toBeUndefined();
    expect(c.precioMaximo).toBeUndefined();
  });
});

describe('aBuscarVuelos', () => {
  it('sin fecha busca hasta el horizonte, por salida, con 1 pasajero y 5 resultados', () => {
    expect(aBuscarVuelos(consulta({ destino: MADRID }), AHORA)).toEqual({
      destino: MADRID.id,
      fechaHasta: '2027-12-10',
      pasajeros: 1,
      orden: OrdenBusqueda.SALIDA,
      pagina: 1,
      tamano: 5,
      origen: undefined,
      fechaDesde: undefined,
    });
  });

  it('con todos los filtros y «barato»', () => {
    const dto = aBuscarVuelos(
      consulta({
        origen: PEREIRA,
        destino: MADRID,
        fechaDesde: '2026-12-12',
        fechaHasta: '2026-12-15',
        horaDesde: '14:00',
        horaHasta: '17:00',
        precioMinimo: 200_000,
        precioMaximo: 500_000,
        clase: Clase.PRIMERA,
        tipo: TipoVuelo.INTERNACIONAL,
        duracionMaxima: 5,
        codigo: 1239,
        barato: true,
      }),
      AHORA,
    );
    expect(dto).toMatchObject({
      origen: PEREIRA.id,
      destino: MADRID.id,
      fechaDesde: '2026-12-12',
      fechaHasta: '2026-12-15',
      horaDesde: '14:00',
      horaHasta: '17:00',
      precioMinimo: 200_000,
      precioMaximo: 500_000,
      clase: 'PRIMERA',
      tipo: 'INTERNACIONAL',
      duracionMaxima: 5,
      codigo: 1239,
      orden: 'PRECIO_ASC',
      pasajeros: 1,
    });
  });
});

describe('criteriosVerTodos', () => {
  it('solo trae lo que se usó, con los nombres de /vuelos', () => {
    expect(
      criteriosVerTodos(
        consulta({
          origen: PEREIRA,
          destino: MADRID,
          fechaDesde: '2026-12-12',
          fechaHasta: '2026-12-12',
          horaDesde: '14:00',
          precioMaximo: 500_000,
          clase: Clase.PRIMERA,
          barato: true,
        }),
      ),
    ).toEqual({
      origen: PEREIRA.id,
      destino: MADRID.id,
      fechaDesde: '2026-12-12',
      fechaHasta: '2026-12-12',
      horaDesde: '14:00',
      precioMaximo: 500_000,
      clase: 'PRIMERA',
      orden: 'PRECIO_ASC',
    });
  });

  it('sin fecha no lleva fechas ni orden, y no lleva pasajeros', () => {
    const criterios = criteriosVerTodos(consulta({ destino: MADRID }));
    expect(criterios).toEqual({ destino: MADRID.id });
    expect(Object.keys(criterios)).not.toContain('pasajeros');
  });
});

describe('descripción de lo buscado', () => {
  it.each([
    [consulta({ origen: PEREIRA, destino: MADRID }), ' de Pereira a Madrid'],
    [consulta({ origen: PEREIRA }), ' desde Pereira'],
    [consulta({ destino: MADRID }), ' a Madrid'],
    [consulta(), ''],
  ])('ruta %#', (c, esperado) => {
    expect(describirRuta(c)).toBe(esperado);
  });

  it.each([
    [
      consulta({ fechaDesde: '2026-12-12', fechaHasta: '2026-12-12' }),
      ' el 12/12/2026',
    ],
    [
      consulta({ fechaDesde: '2026-12-12', fechaHasta: '2026-12-15' }),
      ' del 12/12/2026 al 15/12/2026',
    ],
    [consulta(), ''],
  ])('fecha %#', (c, esperado) => {
    expect(describirFecha(c)).toBe(esperado);
  });

  it('las partes de «Con:» en su orden', () => {
    expect(
      describirFiltros(
        consulta({
          horaDesde: '14:00',
          horaHasta: '17:00',
          precioMinimo: 200_000,
          precioMaximo: 500_000,
          clase: Clase.ECONOMICA,
          tipo: TipoVuelo.NACIONAL,
          duracionMaxima: 5,
          codigo: 1239,
          barato: true,
        }),
      ),
    ).toEqual([
      'salida de 14:00 a 17:00',
      'desde $200.000 hasta $500.000',
      'Económica',
      'Nacional',
      'máximo 5 h',
      'vuelo 1239',
      'primero los más baratos',
    ]);
  });

  it.each([
    [{ horaDesde: '18:00' }, 'salida desde las 18:00'],
    [{ horaHasta: '10:00' }, 'salida hasta las 10:00'],
    [{ precioMinimo: 200_000 }, 'desde $200.000'],
    [{ precioMaximo: 500_000 }, 'hasta $500.000'],
    [{ clase: Clase.PRIMERA }, 'Primera'],
    [{ tipo: TipoVuelo.INTERNACIONAL }, 'Internacional'],
  ])('una sola parte %j', (parcial, esperado) => {
    expect(describirFiltros(consulta(parcial))).toEqual([esperado]);
  });

  it('sin filtros no hay partes', () => {
    expect(describirFiltros(consulta({ origen: PEREIRA }))).toEqual([]);
  });
});

describe('bloques de resultados', () => {
  it('encabezado sin «(hasta 5)» y línea «Con:» con punto final', () => {
    expect(
      parrafos(
        bloquesResultados(
          consulta({
            origen: PEREIRA,
            destino: MADRID,
            fechaDesde: '2026-12-12',
            fechaHasta: '2026-12-12',
            horaDesde: '14:00',
            horaHasta: '17:00',
            precioMaximo: 500_000,
            clase: Clase.PRIMERA,
          }),
        ),
      ),
    ).toEqual([
      'Encontré estos vuelos de Pereira a Madrid el 12/12/2026:',
      'Con: salida de 14:00 a 17:00 · hasta $500.000 · Primera.',
    ]);
  });

  it('sin ruta ni fecha, «Encontré estos vuelos:»', () => {
    expect(parrafos(bloquesResultados(consulta({ barato: true })))[0]).toBe(
      'Encontré estos vuelos:',
    );
  });

  it('«ida y vuelta» agrega el aviso, también sin resultados', () => {
    const c = consulta({ origen: PEREIRA, destino: MADRID, idaYVuelta: true });
    const aviso =
      'Te muestro los vuelos de ida; el regreso lo eliges en Buscar vuelos.';
    expect(parrafos(bloquesResultados(c)).at(-1)).toBe(aviso);
    expect(parrafos(bloquesSinResultados(c)).at(-1)).toBe(aviso);
  });

  it('sin resultados: con la ruta y la fecha, y «con esos filtros» solo si hay filtros', () => {
    expect(
      parrafos(
        bloquesSinResultados(
          consulta({
            origen: PEREIRA,
            destino: MADRID,
            fechaDesde: '2026-12-12',
            fechaHasta: '2026-12-12',
          }),
        ),
      ),
    ).toEqual([
      'No encontré vuelos de Pereira a Madrid el 12/12/2026 por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.',
    ]);
    expect(
      parrafos(
        bloquesSinResultados(
          consulta({ origen: PEREIRA, destino: MADRID, clase: Clase.PRIMERA }),
        ),
      )[0],
    ).toBe(
      'No encontré vuelos de Pereira a Madrid con esos filtros por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.',
    );
  });
});
