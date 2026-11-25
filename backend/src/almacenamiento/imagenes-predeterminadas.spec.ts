import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CARPETA_CIUDADES,
  CARPETA_IMAGENES_SEMILLA,
  IMAGEN_GENERICA,
  mapaImagenesCiudad,
  normalizarNombreCiudad,
  rutaImagenGenerica,
} from './imagenes-predeterminadas';

describe('normalizarNombreCiudad (E4)', () => {
  it.each([
    ['San José del Guaviare', 'san-jose-del-guaviare'],
    ['Bogotá', 'bogota'],
    ['Nueva York', 'nueva-york'],
    ['Cúcuta', 'cucuta'],
    ['  Buenos   Aires ', 'buenos-aires'],
  ])('%s -> %s', (entrada, esperado) => {
    expect(normalizarNombreCiudad(entrada)).toBe(esperado);
  });
});

describe('mapaImagenesCiudad (E4)', () => {
  let carpeta: string;
  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'aerolink-ciudades-'));
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  it('lee extensiones mixtas, ignora otras y usa el primero si el nombre base se repite', () => {
    for (const nombre of [
      'cali.png',
      'madrid.JPG',
      'nueva-york.webp',
      'pasto.png',
      'pasto.jpg',
      'notas.txt',
    ]) {
      writeFileSync(join(carpeta, nombre), 'x');
    }
    const mapa = mapaImagenesCiudad(carpeta);
    expect([...mapa.keys()].sort()).toEqual([
      'cali',
      'madrid',
      'nueva-york',
      'pasto',
    ]);
    expect(mapa.get('madrid')).toBe('madrid.JPG');
    expect(mapa.get('pasto')).toBe('pasto.jpg');
  });

  it('una carpeta que no existe da un mapa vacío', () => {
    expect(mapaImagenesCiudad(join(carpeta, 'nada')).size).toBe(0);
  });

  it('la carpeta del repositorio tiene las 20 imágenes y la genérica existe', () => {
    expect(mapaImagenesCiudad(CARPETA_CIUDADES).size).toBe(20);
    expect(existsSync(join(CARPETA_IMAGENES_SEMILLA, IMAGEN_GENERICA))).toBe(
      true,
    );
    expect(rutaImagenGenerica()).toBe('predeterminadas/vuelo1.jpg');
  });
});
