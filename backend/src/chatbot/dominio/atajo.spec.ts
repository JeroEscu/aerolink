import { CiudadChatbot, ciudadPorNombre, leerAtajo } from './atajo';
import { MENSAJE_FECHA_NO_ENTENDIDA } from './fecha-chatbot';

const nombres = [
  'Pereira',
  'Madrid',
  'Bogotá',
  'San Andrés',
  'San José del Guaviare',
  'Cali',
  'Nueva York',
  'Santa Marta',
  'Buenos Aires',
  'Medellín',
  'Santa Fe de Antioquia',
];
const CIUDADES: CiudadChatbot[] = nombres.map((nombre, i) => ({
  id: `id-${i}`,
  nombre,
}));
const por = (nombre: string) => CIUDADES.find((c) => c.nombre === nombre)!;

/** 29/11/2026, 10:00 en Colombia. */
const AHORA = new Date('2026-11-29T15:00:00Z');

describe('ciudadPorNombre', () => {
  it('compara sin mayúsculas ni tildes y exige el nombre completo', () => {
    expect(ciudadPorNombre('BOGOTA', CIUDADES)).toBe(por('Bogotá'));
    expect(ciudadPorNombre('  san andres ', CIUDADES)).toBe(por('San Andrés'));
    expect(ciudadPorNombre('san', CIUDADES)).toBeUndefined();
    expect(ciudadPorNombre('', CIUDADES)).toBeUndefined();
  });
});

describe('leerAtajo (8.1, plan §5.5)', () => {
  it('«vuelos de Pereira a Madrid»', () => {
    expect(leerAtajo('vuelos de Pereira a Madrid', CIUDADES, AHORA)).toEqual({
      origen: por('Pereira'),
      destino: por('Madrid'),
    });
  });

  it('«VUELOS DE BOGOTA A SAN ANDRES» en mayúsculas y sin tildes', () => {
    expect(leerAtajo('VUELOS DE BOGOTA A SAN ANDRES', CIUDADES, AHORA)).toEqual(
      { origen: por('Bogotá'), destino: por('San Andrés') },
    );
  });

  it('con ciudades de varias palabras y una fecha', () => {
    expect(
      leerAtajo(
        'de San José del Guaviare a Bogotá el 12/12/2026',
        CIUDADES,
        AHORA,
      ),
    ).toEqual({
      origen: por('San José del Guaviare'),
      destino: por('Bogotá'),
      fecha: '2026-12-12',
    });
  });

  it('«desde Cali hacia Nueva York mañana»', () => {
    expect(
      leerAtajo('desde Cali hacia Nueva York mañana', CIUDADES, AHORA),
    ).toEqual({
      origen: por('Cali'),
      destino: por('Nueva York'),
      fecha: '2026-11-30',
    });
  });

  it.each([
    ['de Santa Marta para Buenos Aires', 'Santa Marta', 'Buenos Aires'],
    ['quiero ir de Cali a Medellín', 'Cali', 'Medellín'],
    ['quiero viajar de Cali a Medellín', 'Cali', 'Medellín'],
    ['busco vuelos desde Cali a Medellín', 'Cali', 'Medellín'],
    ['de Cali a Medellín', 'Cali', 'Medellín'],
    ['vuelo de Cali a Medellín', 'Cali', 'Medellín'],
  ])('«%s»', (texto, origen, destino) => {
    const r = leerAtajo(texto, CIUDADES, AHORA);
    expect(r?.origen).toBe(por(origen));
    expect(r?.destino).toBe(por(destino));
  });

  it('acepta «para el» y «el» antes de la fecha, y «hoy»', () => {
    expect(
      leerAtajo('de Pereira a Madrid para el 12/12/2026', CIUDADES, AHORA)
        ?.fecha,
    ).toBe('2026-12-12');
    expect(
      leerAtajo('de Pereira a Madrid el 1-2-2027', CIUDADES, AHORA)?.fecha,
    ).toBe('2027-02-01');
    expect(leerAtajo('de Pereira a Madrid hoy', CIUDADES, AHORA)?.fecha).toBe(
      '2026-11-29',
    );
  });

  it.each([
    ['Quiero vuelos de Bogota a Medellin', 'Bogotá', 'Medellín', undefined],
    [
      'necesito un vuelo de Pereira a Madrid mañana',
      'Pereira',
      'Madrid',
      '2026-11-30',
    ],
    [
      'me ayudas a buscar vuelos desde Cali hacia Nueva York el 12/12/2026',
      'Cali',
      'Nueva York',
      '2026-12-12',
    ],
    ['hay vuelos de Cali a Medellín', 'Cali', 'Medellín', undefined],
    ['hola, vuelos de Bogota a Cali', 'Bogotá', 'Cali', undefined],
    [
      'vuelos de Santa Fe de Antioquia a Cali',
      'Santa Fe de Antioquia',
      'Cali',
      undefined,
    ],
    [
      'vuelos de Cali a Santa Fe de Antioquia hoy',
      'Cali',
      'Santa Fe de Antioquia',
      '2026-11-29',
    ],
    [
      'de San José del Guaviare a Santa Fe de Antioquia',
      'San José del Guaviare',
      'Santa Fe de Antioquia',
      undefined,
    ],
    [
      'vuelos de Cali a San José del Guaviare',
      'Cali',
      'San José del Guaviare',
      undefined,
    ],
  ])(
    'en cualquier parte de la frase: «%s»',
    (texto, origen, destino, fecha) => {
      const r = leerAtajo(texto, CIUDADES, AHORA);
      expect(r?.origen).toBe(por(origen));
      expect(r?.destino).toBe(por(destino));
      expect(r?.fecha).toBe(fecha);
    },
  );

  it('«hola, vuelos de Bogota a San Andres por favor» no es atajo: tras el destino hay texto que no es fecha', () => {
    expect(
      leerAtajo(
        'hola, vuelos de Bogota a San Andres por favor',
        CIUDADES,
        AHORA,
      ),
    ).toBeNull();
  });

  it('«de Pereira a Narnia» no es atajo (solo una es ciudad)', () => {
    expect(leerAtajo('de Pereira a Narnia', CIUDADES, AHORA)).toBeNull();
    expect(leerAtajo('de Narnia a Pereira', CIUDADES, AHORA)).toBeNull();
  });

  it.each([
    ['Pereira'],
    ['vuelos a Madrid'],
    ['quiero ir a Madrid'],
    ['hola'],
    ['de Pereira'],
    ['de Pereira a'],
    [''],
  ])('«%s» no es atajo', (texto) => {
    expect(leerAtajo(texto, CIUDADES, AHORA)).toBeNull();
  });

  it('una fecha inválida dentro del atajo trae el mensaje y deja las dos ciudades', () => {
    expect(
      leerAtajo('de Pereira a Madrid el 31/02/2027', CIUDADES, AHORA),
    ).toEqual({
      origen: por('Pereira'),
      destino: por('Madrid'),
      errorFecha: MENSAJE_FECHA_NO_ENTENDIDA,
    });
  });

  it('una fecha pasada dentro del atajo trae su mensaje', () => {
    const r = leerAtajo('de Pereira a Madrid el 1/1/2020', CIUDADES, AHORA);
    expect(r?.fecha).toBeUndefined();
    expect(r?.errorFecha).toBe(
      'Esa fecha ya pasó. Escribe otra o elige «Omitir fecha».',
    );
  });

  it('con el mismo origen y destino devuelve las dos ciudades iguales', () => {
    expect(leerAtajo('de Cali a Cali', CIUDADES, AHORA)).toEqual({
      origen: por('Cali'),
      destino: por('Cali'),
    });
  });
});
