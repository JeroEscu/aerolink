// Revisa la salida de `ng build` antes de publicarla. Termina con código 1 si algo falla.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const salida = join(raiz, 'dist', 'frontend', 'browser');

const textosProhibidos = ['localhost:3000', '1x00000000000000000000AA'];
const errores = [];

if (!existsSync(join(salida, 'index.html'))) {
  errores.push('Falta index.html en la salida del build.');
}

for (const archivo of ['404.html', '_redirects']) {
  if (existsSync(join(salida, archivo))) {
    errores.push(
      `No debe existir ${archivo} en la salida: rompe el comportamiento de aplicación de una sola página en Cloudflare Pages.`,
    );
  }
}

if (existsSync(salida)) {
  for (const entrada of readdirSync(salida, { recursive: true })) {
    const nombre = String(entrada);
    if (!nombre.endsWith('.js')) continue;
    const contenido = readFileSync(join(salida, nombre), 'utf8');
    for (const texto of textosProhibidos) {
      if (contenido.includes(texto)) {
        errores.push(`El archivo ${nombre} contiene "${texto}", que no debe estar en producción.`);
      }
    }
  }
}

if (errores.length > 0) {
  console.error('Verificación del build fallida:');
  for (const error of errores) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Verificación del build correcta: salida lista para publicar.');
