import { CiudadChatbot, ciudadPorNombre } from './atajo';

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

describe('ciudadPorNombre', () => {
  it('compara sin mayúsculas ni tildes y exige el nombre completo', () => {
    expect(ciudadPorNombre('BOGOTA', CIUDADES)).toBe(por('Bogotá'));
    expect(ciudadPorNombre('  san andres ', CIUDADES)).toBe(por('San Andrés'));
    expect(ciudadPorNombre('san', CIUDADES)).toBeUndefined();
    expect(ciudadPorNombre('', CIUDADES)).toBeUndefined();
  });
});
