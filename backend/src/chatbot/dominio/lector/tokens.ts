/**
 * Palabras del texto ya normalizado (`normalizarTexto`). Cada extractor del
 * lector marca las que usa (`usada`) para que los siguientes no las
 * reutilicen: así «desde» no es a la vez ruta y precio.
 */
export interface Palabra {
  texto: string;
  usada: boolean;
}

/**
 * Parte el texto normalizado en palabras. Separa «->» y los guiones que no
 * van entre dígitos (los de una fecha como «5-1-27» se conservan).
 */
export function tokenizar(normalizado: string): Palabra[] {
  return normalizado
    .replace(/->|(?<!\d)-|-(?!\d)/g, (m) => ` ${m} `)
    .split(/\s+/)
    .filter((texto) => texto !== '')
    .map((texto) => ({ texto, usada: false }));
}

/** El texto de la palabra en `i`, si existe y nadie la usó. */
export function libre(
  palabras: readonly Palabra[],
  i: number,
): string | undefined {
  const palabra = palabras[i];
  return palabra && !palabra.usada ? palabra.texto : undefined;
}

/** Marca como usadas las palabras de `desde` (incluida) a `hasta` (excluida). */
export function marcar(
  palabras: Palabra[],
  desde: number,
  hasta: number,
): void {
  for (let i = Math.max(desde, 0); i < hasta && i < palabras.length; i++) {
    palabras[i].usada = true;
  }
}

/** Dice si desde `i` hay, libres y seguidas, exactamente las palabras de `frase`. */
export function coincide(
  palabras: readonly Palabra[],
  i: number,
  frase: readonly string[],
): boolean {
  return frase.every((texto, k) => libre(palabras, i + k) === texto);
}

/** La primera frase de `frases` que coincide desde `i`, si hay una. */
export function primeraCoincidencia(
  palabras: readonly Palabra[],
  i: number,
  frases: readonly (readonly string[])[],
): readonly string[] | undefined {
  return frases.find((frase) => coincide(palabras, i, frase));
}

/** Entero positivo de hasta 9 dígitos escrito solo con dígitos. */
export function enteroDe(texto: string | undefined): number | undefined {
  return texto !== undefined && /^\d{1,9}$/.test(texto)
    ? Number(texto)
    : undefined;
}
