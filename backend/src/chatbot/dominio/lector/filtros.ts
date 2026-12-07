import { Clase } from '../../../common/enums/clase.enum';
import { TipoVuelo } from '../../../common/enums/tipo-vuelo.enum';
import {
  coincide,
  enteroDe,
  libre,
  marcar,
  primeraCoincidencia,
  type Palabra,
} from './tokens';

const DURACION_MAXIMA_VALIDA = 24;
const CODIGO_MAXIMO_VALIDO = 999_999_999;

const PALABRAS_HORA = ['hora', 'horas', 'hr', 'hrs', 'h'];
const CLAVES_DURACION_MAXIMA: readonly (readonly string[])[] = [
  ['no', 'dure', 'mas', 'de'],
  ['menos', 'de'],
  ['maximo', 'de'],
  ['maximo'],
];

/**
 * Duración máxima del vuelo en horas enteras: «máximo 5 horas», «menos de 5
 * horas», «que no dure más de 5 horas». La duración mínima («más de 3
 * horas»), los rangos («entre 2 y 4 horas»), «2 horas y media» y «corto» se
 * ignoran, pero también se consumen. Más de 24 horas o cero, se ignora.
 */
export function leerDuracion(palabras: Palabra[]): number | undefined {
  let maxima: number | undefined;
  for (let i = 0; i < palabras.length; i++) {
    const clave = libre(palabras, i);
    if (clave === 'corto') {
      marcar(palabras, i, i + 1);
      continue;
    }
    const numeral = (j: number) => {
      const forma = /^(\d{1,3})(h|hr|hrs|hora|horas)?$/.exec(
        libre(palabras, j) ?? '',
      );
      if (!forma) {
        return undefined;
      }
      if (forma[2]) {
        return { valor: Number(forma[1]), fin: j + 1 };
      }
      return PALABRAS_HORA.includes(libre(palabras, j + 1) ?? '')
        ? { valor: Number(forma[1]), fin: j + 2 }
        : undefined;
    };

    // «entre 2 y 4 horas»: duración por rango, se ignora.
    if (clave === 'entre' && /^\d{1,3}$/.test(libre(palabras, i + 1) ?? '')) {
      const segundo =
        libre(palabras, i + 2) === 'y' ? numeral(i + 3) : undefined;
      if (segundo) {
        marcar(palabras, i, segundo.fin);
      }
      continue;
    }

    const maximo = primeraCoincidencia(palabras, i, CLAVES_DURACION_MAXIMA);
    const minimo = coincide(palabras, i, ['mas', 'de'])
      ? ['mas', 'de']
      : undefined;
    const frase = maximo ?? minimo;
    const horas = frase && numeral(i + frase.length);
    if (!frase || !horas) {
      continue;
    }
    let fin = horas.fin;
    if (coincide(palabras, fin, ['y', 'media'])) {
      fin += 2;
    }
    marcar(palabras, i, fin);
    if (
      maximo &&
      fin === horas.fin &&
      horas.valor >= 1 &&
      horas.valor <= DURACION_MAXIMA_VALIDA
    ) {
      maxima ??= horas.valor;
    }
  }
  // «2 horas y media» sin palabra de límite: se consume y no filtra.
  for (let i = 0; i < palabras.length; i++) {
    if (
      /^\d{1,3}$/.test(libre(palabras, i) ?? '') &&
      PALABRAS_HORA.includes(libre(palabras, i + 1) ?? '') &&
      coincide(palabras, i + 2, ['y', 'media'])
    ) {
      marcar(palabras, i, i + 4);
    }
  }
  return maxima;
}

export interface CodigoLeido {
  codigo: number;
}

/**
 * Código de vuelo con su palabra clave: «vuelo 1239», «código 1239», «número
 * 1239», «#1239». Un número suelto nunca es código.
 */
export function leerCodigo(palabras: Palabra[]): CodigoLeido | undefined {
  for (let i = 0; i < palabras.length; i++) {
    const texto = libre(palabras, i) ?? '';
    let numero: number | undefined;
    let fin = i + 1;
    if (['vuelo', 'codigo', 'numero'].includes(texto)) {
      numero = enteroDe(libre(palabras, i + 1));
      fin = i + 2;
    } else if (texto === '#') {
      numero = enteroDe(libre(palabras, i + 1));
      fin = i + 2;
    } else if (/^#\d+$/.test(texto)) {
      numero = enteroDe(texto.slice(1));
    }
    if (numero === undefined) {
      continue;
    }
    marcar(palabras, i, fin);
    if (numero >= 1 && numero <= CODIGO_MAXIMO_VALIDO) {
      return { codigo: numero };
    }
  }
  return undefined;
}

const FRASES_CLASE: readonly {
  clase: Clase;
  frase: readonly string[];
}[] = [
  { clase: Clase.PRIMERA, frase: ['primera', 'clase'] },
  { clase: Clase.PRIMERA, frase: ['first', 'class'] },
  { clase: Clase.PRIMERA, frase: ['primera'] },
  { clase: Clase.PRIMERA, frase: ['first'] },
  ...[
    'economica',
    'turista',
    'coach',
    'basica',
    'estandar',
    'normal',
    'sencilla',
  ].map((palabra) => ({
    clase: Clase.ECONOMICA,
    frase: [palabra],
  })),
];

const FRASES_TIPO: readonly {
  tipo: TipoVuelo;
  frase: readonly string[];
}[] = [
  { tipo: TipoVuelo.NACIONAL, frase: ['dentro', 'del', 'pais'] },
  { tipo: TipoVuelo.INTERNACIONAL, frase: ['fuera', 'del', 'pais'] },
  { tipo: TipoVuelo.INTERNACIONAL, frase: ['al', 'exterior'] },
  ...['internacional', 'internacionales'].map((palabra) => ({
    tipo: TipoVuelo.INTERNACIONAL,
    frase: [palabra],
  })),
  ...[
    'nacional',
    'nacionales',
    'domestico',
    'domesticos',
    'interno',
    'internos',
  ].map((palabra) => ({ tipo: TipoVuelo.NACIONAL, frase: [palabra] })),
];

/** Clase del asiento: económica o primera. «primera vez» no es la clase. */
export function leerClase(palabras: Palabra[]): Clase | undefined {
  for (let i = 0; i < palabras.length; i++) {
    const hallada = FRASES_CLASE.find(({ frase }) =>
      coincide(palabras, i, frase),
    );
    if (!hallada) {
      continue;
    }
    if (hallada.frase[0] === 'primera' && libre(palabras, i + 1) === 'vez') {
      continue;
    }
    marcar(palabras, i, i + hallada.frase.length);
    return hallada.clase;
  }
  return undefined;
}

/** Tipo de vuelo: nacional o internacional. */
export function leerTipo(palabras: Palabra[]): TipoVuelo | undefined {
  for (let i = 0; i < palabras.length; i++) {
    const hallado = FRASES_TIPO.find(({ frase }) =>
      coincide(palabras, i, frase),
    );
    if (hallado) {
      marcar(palabras, i, i + hallado.frase.length);
      return hallado.tipo;
    }
  }
  return undefined;
}

/** «barato» o «baratos»: ordenar por precio de menor a mayor. */
export function leerBarato(palabras: Palabra[]): boolean {
  let hay = false;
  palabras.forEach((palabra, i) => {
    if (
      !palabra.usada &&
      (palabra.texto === 'barato' || palabra.texto === 'baratos')
    ) {
      marcar(palabras, i, i + 1);
      hay = true;
    }
  });
  return hay;
}

/** «ida y vuelta»: la bandera, no es un dato de la búsqueda. */
export function leerIdaYVuelta(palabras: Palabra[]): boolean {
  for (let i = 0; i < palabras.length; i++) {
    if (coincide(palabras, i, ['ida', 'y', 'vuelta'])) {
      marcar(palabras, i, i + 3);
      return true;
    }
  }
  return false;
}
