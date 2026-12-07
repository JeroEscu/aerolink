import type { CiudadChatbot } from '../atajo';
import { normalizarTexto } from '../normalizar';
import { leerRuta } from './ruta';
import { tokenizar } from './tokens';

const nombres = [
  'Pereira',
  'Madrid',
  'Bogotá',
  'Cali',
  'Medellín',
  'San Andrés',
  'Santa Marta',
  'Santa Fe de Antioquia',
  'La Jagua de Ibirico',
];
const CIUDADES: CiudadChatbot[] = nombres.map((nombre, i) => ({
  id: `id-${i}`,
  nombre,
}));

function leer(texto: string) {
  const palabras = tokenizar(normalizarTexto(texto));
  const ruta = leerRuta(palabras, CIUDADES);
  return {
    origen: ruta.origen?.nombre,
    destino: ruta.destino?.nombre,
    conMarcador: ruta.conMarcador,
    sinUsar: palabras.filter((p) => !p.usada).map((p) => p.texto),
  };
}

describe('leerRuta: el par', () => {
  it.each([
    'de Pereira a Madrid',
    'vuelos de Pereira a Madrid',
    'desde Pereira hasta Madrid',
    'desde Pereira a Madrid',
    'de Pereira hacia Madrid',
    'de Pereira para Madrid',
    'Pereira a Madrid',
    'Pereira - Madrid',
    'Pereira -> Madrid',
    'Pereira->Madrid',
    'a Madrid desde Pereira',
    'para Madrid de Pereira',
    'hacia Madrid desde Pereira',
    'VUELOS DE PEREIRA A MADRID',
  ])('%j da Pereira a Madrid', (texto) => {
    expect(leer(texto)).toMatchObject({
      origen: 'Pereira',
      destino: 'Madrid',
      conMarcador: true,
    });
  });

  it('usa las palabras del par y deja las demás', () => {
    expect(leer('quiero vuelos de Pereira a Madrid mañana').sinUsar).toEqual([
      'quiero',
      'vuelos',
      'manana',
    ]);
  });

  it('con otra ciudad suelta, gana el par', () => {
    expect(leer('vuelos de Pereira a Madrid y a Cali')).toMatchObject({
      origen: 'Pereira',
      destino: 'Madrid',
    });
    expect(leer('vuelos a Cali de Pereira a Madrid')).toMatchObject({
      origen: 'Pereira',
      destino: 'Madrid',
    });
  });

  it('origen y destino iguales se devuelven tal cual', () => {
    expect(leer('de Pereira a Pereira')).toMatchObject({
      origen: 'Pereira',
      destino: 'Pereira',
    });
  });

  it('nombres de varias palabras y con «de»', () => {
    expect(leer('de Santa Marta a San Andrés')).toMatchObject({
      origen: 'Santa Marta',
      destino: 'San Andrés',
    });
    expect(leer('de Santa Fe de Antioquia a Bogotá')).toMatchObject({
      origen: 'Santa Fe de Antioquia',
      destino: 'Bogotá',
    });
    expect(leer('desde Cali a La Jagua de Ibirico')).toMatchObject({
      origen: 'Cali',
      destino: 'La Jagua de Ibirico',
    });
  });
});

describe('leerRuta: solo origen o solo destino', () => {
  it.each([
    'vuelos que salen de Pereira',
    'vuelos saliendo desde Cali',
    'vuelos desde Pereira',
    'vuelos de Pereira',
    'vuelos que salgan de Pereira',
  ])('%j solo tiene origen', (texto) => {
    const r = leer(texto);
    expect(r.origen).toBeDefined();
    expect(r.destino).toBeUndefined();
    expect(r.conMarcador).toBe(true);
  });

  it.each([
    'vuelos para Madrid',
    'quiero ir a Madrid',
    'vuelos con destino a Madrid',
    'rumbo a Madrid',
    'a Madrid',
    'quiero viajar a Madrid',
    'vuelos hacia Madrid',
    'quiero llegar a Madrid',
  ])('%j solo tiene destino', (texto) => {
    expect(leer(texto)).toMatchObject({
      origen: undefined,
      destino: 'Madrid',
      conMarcador: true,
    });
  });

  it('origen y destino lejos uno del otro, cada uno con su marcador', () => {
    expect(
      leer('vuelos que salen de Pereira el viernes con destino a Madrid'),
    ).toMatchObject({ origen: 'Pereira', destino: 'Madrid' });
  });
});

describe('leerRuta: lo que no es ruta', () => {
  it('una ciudad sola, sin marcador, no es ruta', () => {
    expect(leer('Madrid')).toMatchObject({
      origen: undefined,
      destino: undefined,
      conMarcador: false,
    });
    expect(leer('vuelos Madrid baratos').conMarcador).toBe(false);
  });

  it.each([
    'vuelos a MAD',
    'vuelos de PER a MAD',
    'vuelos a Narnia',
    'de Narnia a Madrid',
    'vuelos a Mad',
  ])(
    '%j: un código IATA o un nombre fuera del catálogo no es ciudad',
    (texto) => {
      const r = leer(texto);
      expect(r.destino === 'Madrid' && !texto.includes('Madrid')).toBe(false);
      expect(r.conMarcador).toBe(texto === 'de Narnia a Madrid');
    },
  );

  it('«de» y «desde» solo son ruta si los sigue una ciudad', () => {
    expect(leer('desde las 3 hasta las 6')).toMatchObject({
      conMarcador: false,
      sinUsar: ['desde', 'las', '3', 'hasta', 'las', '6'],
    });
    expect(leer('de 8 a 11')).toMatchObject({ conMarcador: false });
    expect(leer('plazo de cancelacion de una compra').conMarcador).toBe(false);
  });

  it('«a» sin ciudad no es ruta', () => {
    expect(leer('a las 8 de la manana').conMarcador).toBe(false);
  });

  it('una ciudad con un conector que no es del par queda como suelta', () => {
    expect(leer('Pereira y Madrid').conMarcador).toBe(false);
  });
});
