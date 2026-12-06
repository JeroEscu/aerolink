import type { CiudadChatbot } from '../atajo';
import { normalizarTexto } from '../normalizar';
import { coincide, libre, marcar, tokenizar, type Palabra } from './tokens';

export interface RutaLeida {
  origen?: CiudadChatbot;
  destino?: CiudadChatbot;
  /** La ruta trae un par o una ciudad con marcador («a Madrid», «desde Pereira»). */
  conMarcador: boolean;
}

interface Aparicion {
  inicio: number;
  fin: number;
  ciudad: CiudadChatbot;
}

const DE_O_DESDE = ['de', 'desde'];
const HACIA_DESTINO = ['a', 'hacia', 'para'];
const CONECTORES_PAR = ['a', 'hacia', 'para', 'hasta', '-', '->'];
const CONECTORES_PAR_SIN_MARCA = ['a', '-', '->'];
const MARCAS_ORIGEN = ['desde', 'de', 'salen', 'saliendo', 'salgan', 'partida'];

/** Palabras de cada ciudad del catálogo, las de más palabras primero. */
function palabrasDeCiudades(ciudades: readonly CiudadChatbot[]) {
  return ciudades
    .map((ciudad) => ({
      ciudad,
      palabras: tokenizar(normalizarTexto(ciudad.nombre)).map((p) => p.texto),
    }))
    .filter(({ palabras }) => palabras.length > 0)
    .sort((a, b) => b.palabras.length - a.palabras.length);
}

function buscarApariciones(
  palabras: readonly Palabra[],
  ciudades: readonly CiudadChatbot[],
): Aparicion[] {
  const catalogo = palabrasDeCiudades(ciudades);
  const apariciones: Aparicion[] = [];
  for (let i = 0; i < palabras.length; i++) {
    const hallada = catalogo.find((c) => coincide(palabras, i, c.palabras));
    if (hallada) {
      apariciones.push({
        inicio: i,
        fin: i + hallada.palabras.length,
        ciudad: hallada.ciudad,
      });
      i += hallada.palabras.length - 1;
    }
  }
  return apariciones;
}

/** El texto entre dos apariciones, si todas sus palabras están libres. */
function entre(
  palabras: readonly Palabra[],
  a: Aparicion,
  b: Aparicion,
): string | undefined {
  if (b.inicio - a.fin !== 1) {
    return undefined;
  }
  return libre(palabras, a.fin);
}

/**
 * Lee la ruta de una búsqueda escrita en texto libre y marca las palabras que
 * usa. Solo cuentan las ciudades del catálogo (nunca códigos IATA ni nombres
 * inventados). Primero se evalúa el par; si no hay, cada ciudad suelta con su
 * marcador. Una ciudad sin marcador no es ruta, salvo en el par «X a Y».
 */
export function leerRuta(
  palabras: Palabra[],
  ciudades: readonly CiudadChatbot[],
): RutaLeida {
  const apariciones = buscarApariciones(palabras, ciudades);
  const antes = (a: Aparicion) => libre(palabras, a.inicio - 1);

  const resolverPar = (
    a: Aparicion,
    b: Aparicion,
    marcas: number[],
  ): RutaLeida => {
    marcar(palabras, a.inicio, b.fin);
    marcas.forEach((i) => marcar(palabras, i, i + 1));
    return { origen: a.ciudad, destino: b.ciudad, conMarcador: true };
  };
  const pares = apariciones
    .slice(0, -1)
    .map((a, k) => ({ a, b: apariciones[k + 1] }));

  // «de/desde X a/hacia/para/hasta Y»
  for (const { a, b } of pares) {
    const medio = entre(palabras, a, b);
    const marca = antes(a);
    if (
      medio &&
      CONECTORES_PAR.includes(medio) &&
      marca &&
      DE_O_DESDE.includes(marca)
    ) {
      return resolverPar(a, b, [a.inicio - 1]);
    }
  }
  // «a/hacia/para Y desde/de X»
  for (const { a, b } of pares) {
    const medio = entre(palabras, a, b);
    const marca = antes(a);
    if (
      medio &&
      DE_O_DESDE.includes(medio) &&
      marca &&
      HACIA_DESTINO.includes(marca)
    ) {
      marcar(palabras, a.inicio - 1, b.fin);
      return { origen: b.ciudad, destino: a.ciudad, conMarcador: true };
    }
  }
  // «X a Y», «X - Y», «X -> Y»
  for (const { a, b } of pares) {
    const medio = entre(palabras, a, b);
    if (medio && CONECTORES_PAR_SIN_MARCA.includes(medio)) {
      return resolverPar(a, b, []);
    }
  }

  // Ciudades sueltas, cada una con su marcador.
  const ruta: RutaLeida = { conMarcador: false };
  for (const aparicion of apariciones) {
    const marca = antes(aparicion);
    if (!marca) {
      continue;
    }
    if (!ruta.origen && MARCAS_ORIGEN.includes(marca)) {
      ruta.origen = aparicion.ciudad;
    } else if (!ruta.destino && HACIA_DESTINO.includes(marca)) {
      ruta.destino = aparicion.ciudad;
    } else {
      continue;
    }
    marcar(palabras, aparicion.inicio - 1, aparicion.fin);
    ruta.conMarcador = true;
  }
  return ruta;
}
