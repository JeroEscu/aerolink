import { coincide, libre, marcar, type Palabra } from './tokens';

export interface PrecioLeido {
  /** Pesos, límite incluido. */
  precioMinimo?: number;
  /** Pesos, límite incluido. */
  precioMaximo?: number;
}

const PRECIO_MINIMO_VALIDO = 1;
const PRECIO_MAXIMO_VALIDO = 99_999_999;
/** Un número sin unidad de dinero solo es precio desde aquí. */
const PRECIO_SIN_UNIDAD = 1000;

const CLAVES_MAXIMO: readonly (readonly string[])[] = [
  ['menos', 'de'],
  ['menor', 'a'],
  ['menor', 'de'],
  ['debajo', 'de'],
  ['hasta'],
  ['maximo'],
  ['como', 'mucho'],
  ['no', 'pase', 'de'],
  ['tope'],
];
const CLAVES_MINIMO: readonly (readonly string[])[] = [
  ['mas', 'de'],
  ['mayor', 'a'],
  ['mayor', 'de'],
  ['encima', 'de'],
  ['desde'],
  ['minimo'],
  ['al', 'menos'],
  ['a', 'partir', 'de'],
];
const OTRAS_MONEDAS = ['dolar', 'dolares', 'usd', 'us', 'euro', 'euros', 'eur'];
const MULTIPLICADORES: Record<string, number> = {
  k: 1000,
  mil: 1000,
  millon: 1_000_000,
  millones: 1_000_000,
};

interface Monto {
  fin: number;
  /** Número escrito, sin multiplicar. */
  base: number;
  /** 1000 o 1.000.000 si el monto lleva «k», «mil» o «millón»; si no, 1. */
  multiplicador: number;
  /** Lleva `$`, «cop», «pesos» o un multiplicador. */
  conUnidad: boolean;
  otraMoneda: boolean;
  /** El número trae decimales: solo valen con «millón» o «millones». */
  decimal: boolean;
}

/** Lee un monto («$300000», «400k», «500 mil», «1.5 millones», «200000 pesos»). */
function leerMonto(palabras: readonly Palabra[], i: number): Monto | undefined {
  let j = i;
  let conUnidad = false;
  if (libre(palabras, j) === 'cop' || libre(palabras, j) === '$') {
    conUnidad = true;
    j++;
  }
  const forma = /^(\$)?(\d+(?:\.\d+)?)(k|mil|millon|millones)?$/.exec(
    libre(palabras, j) ?? '',
  );
  if (!forma) {
    return undefined;
  }
  conUnidad ||= Boolean(forma[1]);
  j++;
  let unidad = forma[3];
  if (!unidad) {
    const siguiente = libre(palabras, j) ?? '';
    if (siguiente in MULTIPLICADORES) {
      unidad = siguiente;
      j++;
    }
  }
  const siguiente = libre(palabras, j);
  if (siguiente === 'pesos' || siguiente === 'cop') {
    conUnidad = true;
    j++;
  }
  const otraMoneda = OTRAS_MONEDAS.includes(libre(palabras, j) ?? '');
  if (otraMoneda) {
    j++;
  }
  const multiplicador = unidad ? MULTIPLICADORES[unidad] : 1;
  return {
    fin: j,
    base: Number(forma[2]),
    multiplicador,
    conUnidad: conUnidad || Boolean(unidad),
    otraMoneda,
    decimal: forma[2].includes('.'),
  };
}

/** Pesos de un monto, o `undefined` si no es un precio válido. */
function pesos(monto: Monto): number | undefined {
  if (
    monto.otraMoneda ||
    (monto.decimal && monto.multiplicador !== MULTIPLICADORES.millon)
  ) {
    return undefined;
  }
  const valor = Math.round(monto.base * monto.multiplicador);
  const esPrecio = monto.conUnidad || valor >= PRECIO_SIN_UNIDAD;
  return esPrecio &&
    valor >= PRECIO_MINIMO_VALIDO &&
    valor <= PRECIO_MAXIMO_VALIDO
    ? valor
    : undefined;
}

/**
 * Lee el precio de una búsqueda en texto libre (pesos) y marca las palabras
 * que usa. Un precio necesita una palabra de máximo, de mínimo o un
 * intervalo («entre N1 y N2», «de N1 a N2»); sin ella el número no se usa. El
 * número lleva unidad de dinero (`$`, «cop», «pesos», «k», «mil», «millón») o
 * vale 1.000 o más. En un intervalo, la unidad del segundo número vale para el
 * primero. Con un mínimo mayor que el máximo se ignoran los dos.
 */
export function leerPrecio(palabras: Palabra[]): PrecioLeido {
  let precioMinimo: number | undefined;
  let precioMaximo: number | undefined;
  let invertido = false;

  for (let i = 0; i < palabras.length; i++) {
    const clave = libre(palabras, i);

    // Intervalo: «entre N1 y N2», «de N1 a N2».
    if (clave === 'entre' || clave === 'de') {
      const primero = leerMonto(palabras, i + 1);
      const conector = primero && libre(palabras, primero.fin);
      const segundo =
        conector === (clave === 'entre' ? 'y' : 'a')
          ? leerMonto(palabras, primero!.fin + 1)
          : undefined;
      if (primero && segundo) {
        if (segundo.multiplicador > 1 && primero.multiplicador === 1) {
          primero.multiplicador = segundo.multiplicador;
          primero.conUnidad = true;
        }
        const minimo = pesos(primero);
        const maximo = pesos(segundo);
        if (minimo !== undefined && maximo !== undefined) {
          marcar(palabras, i, segundo.fin);
          if (minimo > maximo) {
            invertido = true;
          } else {
            precioMinimo ??= minimo;
            precioMaximo ??= maximo;
          }
          continue;
        }
      }
    }

    // Un solo límite: «menos de 500 mil», «desde $150000».
    const esMaximo = CLAVES_MAXIMO.find((frase) =>
      coincide(palabras, i, frase),
    );
    const esMinimo = CLAVES_MINIMO.find((frase) =>
      coincide(palabras, i, frase),
    );
    const frase = esMaximo ?? esMinimo;
    if (!frase) {
      continue;
    }
    const monto = leerMonto(palabras, i + frase.length);
    if (!monto) {
      continue;
    }
    const valor = pesos(monto);
    if (valor === undefined && !monto.otraMoneda) {
      continue;
    }
    marcar(palabras, i, monto.fin);
    if (valor === undefined) {
      continue;
    }
    if (esMaximo) {
      precioMaximo ??= valor;
    } else {
      precioMinimo ??= valor;
    }
  }

  if (
    invertido ||
    (precioMinimo !== undefined &&
      precioMaximo !== undefined &&
      precioMinimo > precioMaximo)
  ) {
    return {};
  }
  return { precioMinimo, precioMaximo };
}
