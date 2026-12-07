import { DateTime } from 'luxon';
import { hoyEnColombia } from '../../../common/validaciones/fecha-nacimiento';
import {
  limiteHorizonte,
  MENSAJE_FECHA_FUERA_DE_HORIZONTE,
} from '../../../vuelos/dominio/horizonte';
import {
  fechaConAnioImplicito,
  fechaIso,
  MENSAJE_FECHA_NO_ENTENDIDA,
  MENSAJE_FECHA_PASADA,
  validarFecha,
  type MotivoFechaInvalida,
} from '../fecha-chatbot';
import { libre, marcar, type Palabra } from './tokens';

/** Fechas de la búsqueda, `AAAA-MM-DD` (un día es `desde` igual a `hasta`), o por qué no sirven. */
export type FechasLeidas =
  | { desde: string; hasta: string }
  | { error: string; motivo: MotivoFechaInvalida };

const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

/** Lunes = 1 … domingo = 7, como `DateTime.weekday`. */
const DIAS: Record<string, number> = {
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
  domingo: 7,
};

interface Hallazgo {
  inicio: number;
  fin: number;
  fechas: FechasLeidas;
}

const noEntendida = (): FechasLeidas => ({
  error: MENSAJE_FECHA_NO_ENTENDIDA,
  motivo: 'FORMATO',
});

const MENSAJE_POR_MOTIVO: Record<MotivoFechaInvalida, string> = {
  FORMATO: MENSAJE_FECHA_NO_ENTENDIDA,
  PASADA: MENSAJE_FECHA_PASADA,
  HORIZONTE: MENSAJE_FECHA_FUERA_DE_HORIZONTE,
};
const conMotivo = (motivo: MotivoFechaInvalida): FechasLeidas => ({
  error: MENSAJE_POR_MOTIVO[motivo],
  motivo,
});

function un(iso: string, ahora: Date): FechasLeidas {
  const valida = validarFecha(iso, ahora);
  return 'fecha' in valida
    ? { desde: valida.fecha, hasta: valida.fecha }
    : valida;
}

/** Valida un rango: el final decide; un inicio ya pasado se recorta a hoy. */
function rango(desde: string, hasta: string, ahora: Date): FechasLeidas {
  const hoy = hoyEnColombia(ahora);
  if (desde > hasta) {
    return noEntendida();
  }
  if (hasta < hoy) {
    return conMotivo('PASADA');
  }
  if (hasta > limiteHorizonte(ahora)) {
    return conMotivo('HORIZONTE');
  }
  return { desde: desde < hoy ? hoy : desde, hasta };
}

function sumarDias(iso: string, dias: number): string {
  return DateTime.fromISO(iso, { zone: 'utc' })
    .plus({ days: dias })
    .toISODate() as string;
}

function diaDeLaSemana(iso: string): number {
  return DateTime.fromISO(iso, { zone: 'utc' }).weekday;
}

function dia(texto: string | undefined): number | undefined {
  return texto !== undefined && /^\d{1,2}$/.test(texto)
    ? Number(texto)
    : undefined;
}

/** «de diciembre» y, si sigue, «de 2027» (o «del 2027»). */
function leerMesYAnio(
  palabras: readonly Palabra[],
  i: number,
): { mes?: number; anio?: number; fin: number } {
  const mes = MESES[libre(palabras, i + 1) ?? ''];
  if (libre(palabras, i) !== 'de' || !mes) {
    return { fin: i };
  }
  let fin = i + 2;
  let anio: number | undefined;
  const conector = libre(palabras, fin);
  const escrito = libre(palabras, fin + 1) ?? '';
  if ((conector === 'de' || conector === 'del') && /^\d{4}$/.test(escrito)) {
    anio = Number(escrito);
    fin += 2;
  }
  return { mes, anio, fin };
}

/** Rango «del 12 al 15 de diciembre», «entre el 12 y el 15». */
function leerRango(
  palabras: readonly Palabra[],
  i: number,
  ahora: Date,
): Hallazgo | undefined {
  const entre = libre(palabras, i) === 'entre';
  const del = libre(palabras, i) === 'del';
  if (!entre && !del) {
    return undefined;
  }
  let j = i + 1;
  if (entre) {
    if (libre(palabras, j) !== 'el') {
      return undefined;
    }
    j++;
  }
  const d1 = dia(libre(palabras, j));
  if (d1 === undefined) {
    return undefined;
  }
  const primero = leerMesYAnio(palabras, j + 1);
  j = primero.fin;
  if (entre ? libre(palabras, j) !== 'y' : libre(palabras, j) !== 'al') {
    return undefined;
  }
  j++;
  if (entre && libre(palabras, j) === 'el') {
    j++;
  }
  const d2 = dia(libre(palabras, j));
  if (d2 === undefined) {
    return undefined;
  }
  const segundo = leerMesYAnio(palabras, j + 1);
  const fin = segundo.fin;

  const hoy = hoyEnColombia(ahora);
  const mesFinal = segundo.mes ?? primero.mes ?? Number(hoy.slice(5, 7));
  const mesInicial = primero.mes ?? mesFinal;
  const anioEscrito = segundo.anio ?? primero.anio;
  let final: string | undefined;
  let anioFinal: number;
  if (anioEscrito !== undefined) {
    anioFinal = anioEscrito;
    final = fechaIso(d2, mesFinal, anioFinal);
  } else if (segundo.mes || primero.mes) {
    final = fechaConAnioImplicito(d2, mesFinal, ahora);
    anioFinal = final ? Number(final.slice(0, 4)) : 0;
  } else {
    anioFinal = Number(hoy.slice(0, 4));
    final = fechaIso(d2, mesFinal, anioFinal);
  }
  let inicial = fechaIso(d1, mesInicial, anioFinal);
  if (final && inicial && inicial > final && mesInicial !== mesFinal) {
    inicial = fechaIso(d1, mesInicial, anioFinal - 1);
  }
  return {
    inicio: i,
    fin,
    fechas: final && inicial ? rango(inicial, final, ahora) : noEntendida(),
  };
}

const NUMERICA_CON_ANIO = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/;
const NUMERICA_SIN_ANIO = /^(\d{1,2})\/(\d{1,2})$/;

/** `d/m/aa`, `d/m/aaaa`, `d-m-aaaa`, `d/m`, «12 de diciembre [de 2027]». */
function leerDia(
  palabras: readonly Palabra[],
  i: number,
  ahora: Date,
): Hallazgo | undefined {
  const texto = libre(palabras, i) ?? '';
  const conAnio = NUMERICA_CON_ANIO.exec(texto);
  const sinAnio = NUMERICA_SIN_ANIO.exec(texto);
  let fecha: string | undefined;
  let fin = i + 1;
  if (conAnio) {
    const anio = Number(conAnio[3]);
    fecha = fechaIso(
      Number(conAnio[1]),
      Number(conAnio[2]),
      conAnio[3].length === 2 ? 2000 + anio : anio,
    );
  } else if (sinAnio) {
    fecha = fechaConAnioImplicito(
      Number(sinAnio[1]),
      Number(sinAnio[2]),
      ahora,
    );
  } else if (dia(texto) !== undefined) {
    const { mes, anio, fin: despues } = leerMesYAnio(palabras, i + 1);
    if (!mes) {
      return undefined;
    }
    fin = despues;
    fecha =
      anio === undefined
        ? fechaConAnioImplicito(Number(texto), mes, ahora)
        : fechaIso(Number(texto), mes, anio);
  } else {
    return undefined;
  }
  const inicio = libre(palabras, i - 1) === 'el' ? i - 1 : i;
  return {
    inicio,
    fin,
    fechas: fecha ? un(fecha, ahora) : noEntendida(),
  };
}

/** «hoy», «mañana» (si no la precede «la») y «pasado mañana». */
function leerRelativa(
  palabras: readonly Palabra[],
  i: number,
  ahora: Date,
): Hallazgo | undefined {
  const hoy = hoyEnColombia(ahora);
  const texto = libre(palabras, i);
  if (texto === 'hoy') {
    return { inicio: i, fin: i + 1, fechas: un(hoy, ahora) };
  }
  if (texto === 'pasado' && libre(palabras, i + 1) === 'manana') {
    return { inicio: i, fin: i + 2, fechas: un(sumarDias(hoy, 2), ahora) };
  }
  if (texto === 'manana' && libre(palabras, i - 1) !== 'la') {
    return { inicio: i, fin: i + 1, fechas: un(sumarDias(hoy, 1), ahora) };
  }
  return undefined;
}

/**
 * «el viernes» y «este viernes»: la siguiente ocurrencia, hoy incluido. «El
 * próximo viernes»: ese día dentro de la semana siguiente, de lunes a domingo
 * (la misma de «la próxima semana»).
 */
function leerDiaDeLaSemana(
  palabras: readonly Palabra[],
  i: number,
  ahora: Date,
): Hallazgo | undefined {
  const objetivo = DIAS[libre(palabras, i) ?? ''];
  if (!objetivo) {
    return undefined;
  }
  let inicio = i;
  let fin = i + 1;
  let proximo = false;
  if (libre(palabras, inicio - 1) === 'proximo') {
    proximo = true;
    inicio--;
  } else if (libre(palabras, fin) === 'proximo') {
    proximo = true;
    fin++;
  }
  const articulo = libre(palabras, inicio - 1);
  if (articulo === 'el' || articulo === 'este') {
    inicio--;
  }
  const hoy = hoyEnColombia(ahora);
  const diferencia = (objetivo - diaDeLaSemana(hoy) + 7) % 7;
  const diaHoy = diaDeLaSemana(hoy);
  // «próximo»: ese día en la semana calendaria siguiente (de lunes a domingo).
  const iso = proximo
    ? sumarDias(hoy, 8 - diaHoy + objetivo - 1)
    : sumarDias(hoy, diferencia);
  return { inicio, fin, fechas: un(iso, ahora) };
}

/** «esta semana», «la próxima semana», «el fin de semana», «este finde». */
function leerSemana(
  palabras: readonly Palabra[],
  i: number,
  ahora: Date,
): Hallazgo | undefined {
  const hoy = hoyEnColombia(ahora);
  const diaHoy = diaDeLaSemana(hoy);
  const texto = libre(palabras, i);

  let inicio = i;
  let fin: number;
  let desde: string;
  let hasta: string;
  if (
    texto === 'fin' &&
    libre(palabras, i + 1) === 'de' &&
    libre(palabras, i + 2) === 'semana'
  ) {
    fin = i + 3;
  } else if (texto === 'finde') {
    fin = i + 1;
  } else {
    fin = 0;
  }
  if (fin) {
    const sabado = diaHoy >= 6 ? hoy : sumarDias(hoy, 6 - diaHoy);
    desde = sabado;
    hasta = diaHoy === 7 ? hoy : sumarDias(sabado, 1);
    const articulo = libre(palabras, inicio - 1);
    if (articulo === 'el' || articulo === 'este') {
      inicio--;
    }
    return { inicio, fin, fechas: rango(desde, hasta, ahora) };
  }

  const semana = texto === 'semana';
  const anterior = libre(palabras, i - 1);
  const siguiente = libre(palabras, i + 1);
  if (texto === 'esta' && siguiente === 'semana') {
    return {
      inicio,
      fin: i + 2,
      fechas: rango(hoy, sumarDias(hoy, 7 - diaHoy), ahora),
    };
  }
  const proxima =
    (texto === 'proxima' && siguiente === 'semana' && { inicio, fin: i + 2 }) ||
    (semana && siguiente === 'proxima' && { inicio, fin: i + 2 }) ||
    (semana &&
      siguiente === 'que' &&
      libre(palabras, i + 2) === 'viene' && { inicio, fin: i + 3 });
  if (proxima) {
    const lunes = sumarDias(hoy, 8 - diaHoy);
    const articulo =
      proxima.inicio === i && anterior === 'la' && texto !== 'semana';
    return {
      inicio: articulo ? proxima.inicio - 1 : proxima.inicio,
      fin: proxima.fin,
      fechas: rango(lunes, sumarDias(lunes, 6), ahora),
    };
  }
  return undefined;
}

/**
 * Lee la fecha o el rango de fechas de una búsqueda en texto libre y marca
 * las palabras que usa. Si la frase trae varias, vale la primera. Año
 * implícito, recortes y mensajes: ver `FechasLeidas`; un rango sin año toma el
 * año de su fecha final. `undefined` si no hay ninguna.
 */
export function leerFechas(
  palabras: Palabra[],
  ahora: Date = new Date(),
): FechasLeidas | undefined {
  for (let i = 0; i < palabras.length; i++) {
    if (palabras[i].usada) {
      continue;
    }
    const hallazgo =
      leerRango(palabras, i, ahora) ??
      leerDia(palabras, i, ahora) ??
      leerRelativa(palabras, i, ahora) ??
      leerDiaDeLaSemana(palabras, i, ahora) ??
      leerSemana(palabras, i, ahora);
    if (hallazgo) {
      marcar(palabras, hallazgo.inicio, hallazgo.fin);
      return hallazgo.fechas;
    }
  }
  return undefined;
}
