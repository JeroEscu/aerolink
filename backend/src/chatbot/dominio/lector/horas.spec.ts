import { normalizarTexto } from '../normalizar';
import { leerHoras } from './horas';
import { tokenizar } from './tokens';

function leer(texto: string) {
  const palabras = tokenizar(normalizarTexto(texto));
  const horas = leerHoras(palabras);
  return {
    ...horas,
    sinUsar: palabras.filter((p) => !p.usada).map((p) => p.texto),
  };
}

const horas = (texto: string) => {
  const { horaDesde, horaHasta } = leer(texto);
  return [horaDesde, horaHasta];
};

describe('leerHoras: rangos', () => {
  it.each([
    ['entre las 2 y las 5', '14:00', '17:00'],
    ['de las 8 a las 11 de la mañana', '08:00', '11:00'],
    ['desde las 3 hasta las 6', '15:00', '18:00'],
    ['de las 8 a las 11 de la noche', '20:00', '23:00'],
    ['entre las 10 y las 2 pm', '10:00', '14:00'],
    ['entre las 3:30 pm y las 5 pm', '15:30', '17:00'],
    ['entre las 7 y las 9', '07:00', '09:00'],
    ['entre las 11 y las 12', '11:00', '12:00'],
    ['de 8 am a 11 am', '08:00', '11:00'],
    ['de 9 a las 11', '09:00', '11:00'],
    ['entre las 13 y las 20', '13:00', '20:00'],
  ])('%j da %s a %s', (texto, desde, hasta) => {
    expect(horas(texto)).toEqual([desde, hasta]);
  });

  it('consume las palabras del rango', () => {
    expect(leer('vuelos entre las 2 y las 5 a madrid').sinUsar).toEqual([
      'vuelos',
      'a',
      'madrid',
    ]);
  });
});

describe('leerHoras: un solo límite', () => {
  it.each([
    ['después de las 6', '18:00', undefined],
    ['a partir de las 6', '18:00', undefined],
    ['antes de las 10', undefined, '10:00'],
    ['máximo a las 8 pm', undefined, '20:00'],
    ['hasta las 8 pm', undefined, '20:00'],
    ['hasta las 6', undefined, '18:00'],
    ['máximo a las 8', undefined, '08:00'],
    ['a partir de las 5 am', '05:00', undefined],
    ['después de las 9 de la noche', '21:00', undefined],
    ['después de las 3:30 pm', '15:30', undefined],
    ['desde las 3', '15:00', undefined],
    ['después de las 12', '12:00', undefined],
    ['después de las 12 am', '00:00', undefined],
    ['antes de las 8h', undefined, '08:00'],
    ['después de las 15', '15:00', undefined],
    ['después de las 1', '13:00', undefined],
    ['antes de la 1 pm', undefined, '13:00'],
  ])('%j', (texto, desde, hasta) => {
    expect(horas(texto)).toEqual([desde, hasta]);
  });

  it('«y» entre un límite y otro: después de las 6 y antes de las 10 cruza y se ignora', () => {
    expect(horas('después de las 8 pm y antes de las 11 pm')).toEqual([
      '20:00',
      '23:00',
    ]);
    expect(horas('después de las 6 y antes de las 10')).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe('leerHoras: franjas', () => {
  it.each([
    ['en la madrugada', '00:00', '05:59'],
    ['por la mañana', '06:00', '11:59'],
    ['en la mañana', '06:00', '11:59'],
    ['en la tarde', '12:00', '18:59'],
    ['por la tarde', '12:00', '18:59'],
    ['de noche', '19:00', '23:59'],
    ['por la noche', '19:00', '23:59'],
    ['de madrugada', '00:00', '05:59'],
    ['de la tarde', '12:00', '18:59'],
  ])('%j da %s a %s', (texto, desde, hasta) => {
    expect(horas(texto)).toEqual([desde, hasta]);
  });

  it('«mañana» sin «la» es el día, no la franja', () => {
    expect(horas('vuelos mañana')).toEqual([undefined, undefined]);
    expect(leer('vuelos mañana').sinUsar).toEqual(['vuelos', 'manana']);
    expect(horas('vuelos de mañana')).toEqual([undefined, undefined]);
  });

  it('«mañana en la mañana»: el día queda libre y la franja se lee', () => {
    const r = leer('cali mañana en la mañana');
    expect([r.horaDesde, r.horaHasta]).toEqual(['06:00', '11:59']);
    expect(r.sinUsar).toEqual(['cali', 'manana']);
  });

  it('«de la mañana» pegado a una hora es am, no franja', () => {
    expect(horas('después de las 8 de la mañana')).toEqual([
      '08:00',
      undefined,
    ]);
    expect(horas('después de las 8 de la tarde')).toEqual(['20:00', undefined]);
  });

  it('una hora explícita gana a la franja', () => {
    expect(horas('después de las 6 en la tarde')).toEqual(['18:00', undefined]);
    expect(horas('antes de las 10 por la mañana')).toEqual([
      undefined,
      '10:00',
    ]);
  });

  it('«buenas noches» y «buenas tardes» no son franja', () => {
    expect(horas('buenas noches')).toEqual([undefined, undefined]);
    expect(horas('buenas tardes')).toEqual([undefined, undefined]);
  });
});

describe('leerHoras: lo que se ignora', () => {
  it.each([
    'a las 8',
    'a las 8 de la mañana',
    'a las 3:30',
    '8 pm',
    'a la 1',
    'de 10 pm a 2 am',
    'de las 11 pm a las 2 am',
    'entre las 8 pm y las 6 am',
  ])('%j no da filtro de hora', (texto) => {
    expect(horas(texto)).toEqual([undefined, undefined]);
  });

  it('una hora exacta se consume, sin filtro', () => {
    expect(leer('vuelos a las 8 de la mañana').sinUsar).toEqual([
      'vuelos',
      'a',
    ]);
  });

  it('un rango que cruza la medianoche se ignora aunque traiga franja', () => {
    expect(horas('de 10 pm a 2 am por la noche')).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe('leerHoras: un número sin marca no es hora', () => {
  it.each([
    'de 8 a 11',
    'de 3 a 5',
    'entre 2 y 5',
    'desde 3',
    'hasta 5 horas',
    'máximo 5 horas',
    'máximo 5h',
    'antes de 10',
    'entre el 12 y el 15',
    'del 12 al 15',
    'entre 200 mil y 400 mil',
    'de 300000 a 600000',
    'menos de 500 mil',
    'vuelo 1239',
    '12/12',
    'hasta $500000',
    'hasta 400k',
  ])('%j', (texto) => {
    const r = leer(texto);
    expect([r.horaDesde, r.horaHasta]).toEqual([undefined, undefined]);
    expect(r.sinUsar.join(' ')).toBe(normalizarTexto(texto));
  });

  it('valores fuera de rango no son hora', () => {
    expect(horas('después de las 25')).toEqual([undefined, undefined]);
    expect(horas('después de las 13 pm')).toEqual([undefined, undefined]);
    expect(horas('después de las 3:75')).toEqual([undefined, undefined]);
  });
});
