import { coincide, libre, marcar, type Palabra } from './tokens';

export interface HorasLeidas {
  /** `HH:mm`, límite incluido. */
  horaDesde?: string;
  /** `HH:mm`, límite incluido. */
  horaHasta?: string;
}

type Marca = 'AM' | 'PM';
type Franja = 'madrugada' | 'manana' | 'tarde' | 'noche';

const FRANJAS: Record<Franja, { desde: string; hasta: string; marca: Marca }> =
  {
    madrugada: { desde: '00:00', hasta: '05:59', marca: 'AM' },
    manana: { desde: '06:00', hasta: '11:59', marca: 'AM' },
    tarde: { desde: '12:00', hasta: '18:59', marca: 'PM' },
    noche: { desde: '19:00', hasta: '23:59', marca: 'PM' },
  };

const PREPOSICIONES_FRANJA = ['de', 'en', 'por'];
const CLAVES_DESDE: readonly (readonly string[])[] = [
  ['despues', 'de'],
  ['a', 'partir', 'de'],
  ['desde'],
];
const CLAVES_HASTA: readonly (readonly string[])[] = [
  ['antes', 'de'],
  ['hasta'],
  ['maximo', 'a'],
  ['maximo'],
];

/** Una hora escrita: «las 3», «3:30 pm», «8h», «9 de la noche». */
interface HoraEscrita {
  fin: number;
  numero: number;
  minuto: number;
  marca?: Marca;
  /** Trae «las», «:», am/pm, «h» o una franja: solo así un número es hora. */
  marcada: boolean;
  /** Su única marca es la «h» pegada al número. */
  soloH: boolean;
}

function franjaEn(
  palabras: readonly Palabra[],
  i: number,
): { franja: Franja; fin: number } | undefined {
  const preposicion = libre(palabras, i);
  if (!preposicion || !PREPOSICIONES_FRANJA.includes(preposicion)) {
    return undefined;
  }
  const conLa = libre(palabras, i + 1) === 'la';
  const nombre = libre(palabras, i + (conLa ? 2 : 1)) as Franja | undefined;
  if (!nombre || !(nombre in FRANJAS)) {
    return undefined;
  }
  // «de mañana» o «en mañana» sin «la» es el día siguiente, no la franja.
  if (nombre === 'manana' && !conLa) {
    return undefined;
  }
  return { franja: nombre, fin: i + (conLa ? 3 : 2) };
}

/** Lee una hora que empieza en `i` (con «las» o «la 1» opcional). */
function leerHora(
  palabras: readonly Palabra[],
  i: number,
): HoraEscrita | undefined {
  let j = i;
  let marcada = false;
  const primera = libre(palabras, j);
  if (
    primera === 'las' ||
    (primera === 'la' && libre(palabras, j + 1) === '1')
  ) {
    marcada = true;
    j++;
  }
  const conLas = marcada;
  const forma = /^(\d{1,2})(?::(\d{2}))?(am|pm|h)?$/.exec(
    libre(palabras, j) ?? '',
  );
  if (!forma) {
    return undefined;
  }
  const numero = Number(forma[1]);
  const minuto = forma[2] ? Number(forma[2]) : 0;
  let marca: Marca | undefined;
  let soloH = false;
  if (forma[2]) {
    marcada = true;
  }
  if (forma[3] === 'h') {
    soloH = !forma[2] && !conLas;
    marcada = true;
  } else if (forma[3]) {
    marca = forma[3] === 'am' ? 'AM' : 'PM';
    marcada = true;
  }
  j++;
  if (!marca) {
    const a = libre(palabras, j);
    const b = libre(palabras, j + 1);
    if (a === 'am' || a === 'pm') {
      marca = a === 'am' ? 'AM' : 'PM';
      marcada = true;
      j++;
    } else if ((a === 'a' || a === 'p') && b === 'm') {
      marca = a === 'a' ? 'AM' : 'PM';
      marcada = true;
      j += 2;
    }
  }
  const franja = franjaEn(palabras, j);
  if (franja) {
    marca ??= FRANJAS[franja.franja].marca;
    marcada = true;
    j = franja.fin;
  }
  if (minuto > 59) {
    return undefined;
  }
  return { fin: j, numero, minuto, marca, marcada, soloH: soloH && !marca };
}

/** Hora del día 0 a 23 según el número y la marca; `undefined` si no existe. */
function convertir(
  numero: number,
  marca: Marca | undefined,
): number | undefined {
  if (marca === 'AM') {
    return numero === 12 ? 0 : numero >= 1 && numero <= 11 ? numero : undefined;
  }
  if (marca === 'PM') {
    return numero === 12
      ? 12
      : numero >= 1 && numero <= 11
        ? numero + 12
        : undefined;
  }
  if (numero >= 1 && numero <= 6) {
    return numero + 12;
  }
  return numero <= 23 ? numero : undefined;
}

function formato(hora: number, minuto: number): string {
  return `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
}

function valor(
  hora: HoraEscrita,
  marca: Marca | undefined = hora.marca,
): string | undefined {
  const convertida = convertir(hora.numero, marca);
  return convertida === undefined
    ? undefined
    : formato(convertida, hora.minuto);
}

/**
 * Lee la hora de salida de una búsqueda en texto libre y marca las palabras
 * que usa. Un número solo es hora si trae «las», «h», «:», am/pm o una franja;
 * por eso «de 8 a 11» sin marca no lo es. Sin am/pm ni franja, de 1 a 6 se lee
 * de la tarde, de 7 a 12 tal cual y de 13 a 23 tal cual. «a las 8» (hora
 * exacta) y un rango que cruza la medianoche se ignoran.
 */
export function leerHoras(palabras: Palabra[]): HorasLeidas {
  let horaDesde: string | undefined;
  let horaHasta: string | undefined;
  let cruzaLaMedianoche = false;

  // 1. Rangos: «entre las 2 y las 5», «de las 8 a las 11», «desde las 3 hasta las 6».
  for (let i = 0; i < palabras.length; i++) {
    const clave = libre(palabras, i);
    if (clave !== 'entre' && clave !== 'de' && clave !== 'desde') {
      continue;
    }
    const x = leerHora(palabras, i + 1);
    if (!x) {
      continue;
    }
    const conector = libre(palabras, x.fin);
    const esperados = clave === 'entre' ? ['y'] : ['a', 'hasta'];
    if (!conector || !esperados.includes(conector)) {
      continue;
    }
    const y = leerHora(palabras, x.fin + 1);
    if (!y || !(x.marcada || y.marcada)) {
      continue;
    }
    marcar(palabras, i, y.fin);
    let inicio = valor(x, x.marca ?? y.marca);
    const final = valor(y, y.marca ?? x.marca);
    if (inicio && final && inicio > final && !x.marca) {
      inicio = valor(x);
    }
    if (inicio && final && inicio <= final) {
      horaDesde ??= inicio;
      horaHasta ??= final;
    } else {
      cruzaLaMedianoche = true;
    }
  }

  // 2. Un solo límite: «después de las 6», «antes de las 10», «hasta las 8 pm».
  for (let i = 0; i < palabras.length; i++) {
    const desde = CLAVES_DESDE.find((frase) => coincide(palabras, i, frase));
    const hasta = CLAVES_HASTA.find((frase) => coincide(palabras, i, frase));
    const frase = desde ?? hasta;
    if (!frase) {
      continue;
    }
    const hora = leerHora(palabras, i + frase.length);
    if (!hora?.marcada || (hora.soloH && frase[0] === 'maximo')) {
      continue;
    }
    marcar(palabras, i, hora.fin);
    const texto = valor(hora);
    if (!texto) {
      continue;
    }
    if (desde) {
      horaDesde ??= texto;
    } else {
      horaHasta ??= texto;
    }
  }

  // 3. Una hora suelta («a las 8», «3:30 pm») es hora exacta: se ignora.
  for (let i = 0; i < palabras.length; i++) {
    const hora = leerHora(palabras, i);
    if (hora?.marcada && !hora.soloH) {
      marcar(palabras, i, hora.fin);
    }
  }

  // 4. Franjas: «en la tarde», «de noche», «por la mañana».
  let franjaLeida: Franja | undefined;
  for (let i = 0; i < palabras.length; i++) {
    const franja = franjaEn(palabras, i);
    if (franja) {
      franjaLeida ??= franja.franja;
      marcar(palabras, i, franja.fin);
    }
  }
  if (franjaLeida && !horaDesde && !horaHasta && !cruzaLaMedianoche) {
    horaDesde = FRANJAS[franjaLeida].desde;
    horaHasta = FRANJAS[franjaLeida].hasta;
  }

  if (horaDesde && horaHasta && horaDesde > horaHasta) {
    return {};
  }
  return { horaDesde, horaHasta };
}
