import { sugerenciasDePaso, sugerirCiudades } from './sugerencias-ciudad';

const ciudades = [
  { id: '1', nombre: 'Bogotá' },
  { id: '2', nombre: 'Madrid' },
  { id: '3', nombre: 'Manizales' },
  { id: '4', nombre: 'San Andrés' },
  { id: '5', nombre: 'San José del Guaviare' },
  { id: '6', nombre: 'Pereira' },
  { id: '7', nombre: 'Santa Marta' },
  { id: '8', nombre: 'Nueva York' },
  { id: '9', nombre: 'Medellín' },
  { id: '10', nombre: 'Maicao' },
  { id: '11', nombre: 'Mompós' },
  { id: '12', nombre: 'Montería' },
];
const nombres = (texto: string, excluir?: string) =>
  sugerirCiudades(texto, ciudades, excluir).map((c) => c.nombre);

describe('sugerirCiudades', () => {
  it('«ma» sugiere Madrid y Manizales', () => {
    expect(nombres('ma')).toEqual(expect.arrayContaining(['Madrid', 'Manizales']));
  });

  it('«san» sugiere San Andrés y San José del Guaviare', () => {
    expect(nombres('san')).toEqual(expect.arrayContaining(['San Andrés', 'San José del Guaviare']));
  });

  it('no distingue mayúsculas ni tildes', () => {
    expect(nombres('SAN ANDRES')).toEqual(['San Andrés']);
    expect(nombres('bogota')).toEqual(['Bogotá']);
    expect(nombres('medellin')).toEqual(['Medellín']);
  });

  it('coincide con el inicio de cualquier palabra', () => {
    expect(nombres('guaviare')).toEqual(['San José del Guaviare']);
    expect(nombres('york')).toEqual(['Nueva York']);
  });

  it('las que empiezan por el texto van antes que las de una palabra interior', () => {
    expect(nombres('san')[0]).toBe('San Andrés');
    expect(nombres('marta')).toEqual(['Santa Marta']);
  });

  it('devuelve como máximo 5', () => {
    expect(nombres('m').length).toBe(5);
  });

  it('en DESTINO no incluye la ciudad de origen', () => {
    expect(nombres('ma', '2')).not.toContain('Madrid');
    expect(nombres('ma', '2')).toContain('Manizales');
  });

  it('sin texto o sin coincidencias no sugiere nada', () => {
    expect(nombres('')).toEqual([]);
    expect(nombres('   ')).toEqual([]);
    expect(nombres('zzz')).toEqual([]);
  });
});

describe('sugerenciasDePaso', () => {
  it('«Cualquier ciudad» va primera, también con el campo vacío', () => {
    expect(sugerenciasDePaso('', ciudades)).toEqual([
      { id: 'CUALQUIERA', nombre: 'Cualquier ciudad' },
    ]);
  });

  it('con texto, le siguen las ciudades que encajan', () => {
    const lista = sugerenciasDePaso('mad', ciudades).map((c) => c.nombre);
    expect(lista).toEqual(['Cualquier ciudad', 'Madrid']);
  });

  it('el origen se excluye en el destino pero «Cualquier ciudad» sigue', () => {
    const lista = sugerenciasDePaso('mad', ciudades, '2').map((c) => c.nombre);
    expect(lista).toEqual(['Cualquier ciudad']);
  });
});
