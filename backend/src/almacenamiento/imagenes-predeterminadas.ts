import { Logger } from '@nestjs/common';
import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';

/** `backend/semillas/imagenes`, igual desde `src/` (pruebas) y desde `dist/` (producción). */
export const CARPETA_IMAGENES_SEMILLA = join(
  __dirname,
  '..',
  '..',
  'semillas',
  'imagenes',
);

/**
 * Logotipo del pasabordo (plan 022 §7). Vive junto a las semillas, así se halla igual
 * desde `src/` y desde `dist/`. No se sirve por HTTP ni lo sube `imagenes:subir`.
 */
export const RUTA_LOGO = join(CARPETA_IMAGENES_SEMILLA, 'logo.png');

/** Imágenes predeterminadas por ciudad de destino (`<ciudad-normalizada>.<ext>`). */
export const CARPETA_CIUDADES = join(CARPETA_IMAGENES_SEMILLA, 'ciudades');

/** La única definición de la imagen genérica (dentro de `CARPETA_IMAGENES_SEMILLA`). */
export const IMAGEN_GENERICA = 'vuelo1.jpg';

/** Prefijo de las rutas públicas de las predeterminadas, iguales en local y en Supabase. */
export const PREFIJO_PREDETERMINADAS = 'predeterminadas';
export const PREFIJO_CIUDADES = `${PREFIJO_PREDETERMINADAS}/ciudades`;

const EXTENSIONES = new Set(['.jpg', '.png', '.webp']);

/** Única función de normalización: minúsculas, sin tildes, espacios a guiones. */
export function normalizarNombreCiudad(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-');
}

/** Ruta relativa de la imagen genérica. */
export function rutaImagenGenerica(): string {
  return `${PREFIJO_PREDETERMINADAS}/${IMAGEN_GENERICA}`;
}

/**
 * Lee la carpeta una vez y devuelve nombre normalizado -> archivo. Si dos archivos
 * comparten nombre base usa el primero en orden alfabético y avisa en el log.
 */
export function mapaImagenesCiudad(
  carpeta: string = CARPETA_CIUDADES,
): Map<string, string> {
  const mapa = new Map<string, string>();
  let archivos: string[] = [];
  try {
    archivos = readdirSync(carpeta).sort();
  } catch {
    new Logger('ImagenesPredeterminadas').warn(
      'No se encontró la carpeta de imágenes de ciudad.',
    );
    return mapa;
  }
  for (const archivo of archivos) {
    const extension = extname(archivo).toLowerCase();
    if (!EXTENSIONES.has(extension)) {
      continue;
    }
    const nombre = normalizarNombreCiudad(archivo.slice(0, -extension.length));
    if (mapa.has(nombre)) {
      new Logger('ImagenesPredeterminadas').warn(
        `Hay más de una imagen para "${nombre}"; se usa ${mapa.get(nombre)}.`,
      );
      continue;
    }
    mapa.set(nombre, archivo);
  }
  return mapa;
}
