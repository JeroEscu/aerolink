const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;
const EDAD_MAXIMA_ANOS = 120;
const EDAD_MINIMA_ADMINISTRADOR_ANOS = 18;

export const MENSAJE_FECHA_NACIMIENTO_INVALIDA =
  'La fecha de nacimiento no es válida: no puede ser futura ni de hace más de 120 años.';

export const MENSAJE_ADMINISTRADOR_MENOR_DE_EDAD =
  'Debes ser mayor de edad (18 años o más) para registrarte como administrador.';

/** Fecha de hoy en Colombia (America/Bogota) como AAAA-MM-DD. */
export function hoyEnColombia(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

function existe(anio: number, mes: number, dia: number): boolean {
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

/** Hoy menos `anos` años (29 de febrero que no existe pasa al 28). */
function restarAnos(hoy: string, anos: number): string {
  const [, anio, mes, dia] = FORMATO.exec(hoy) as RegExpExecArray;
  const anioLimite = Number(anio) - anos;
  const diaLimite = existe(anioLimite, Number(mes), Number(dia))
    ? Number(dia)
    : 28;
  return `${String(anioLimite).padStart(4, '0')}-${mes}-${String(diaLimite).padStart(2, '0')}`;
}

/** Fecha más antigua permitida: hoy menos 120 años (29 de febrero pasa al 28). */
function limiteInferior(hoy: string): string {
  return restarAnos(hoy, EDAD_MAXIMA_ANOS);
}

/**
 * Fecha real en formato AAAA-MM-DD, no futura y de no más de 120 años,
 * según la fecha actual de Colombia. `ahora` permite simular el reloj.
 */
export function esFechaNacimientoValida(
  valor: unknown,
  ahora: Date = new Date(),
): boolean {
  if (typeof valor !== 'string') {
    return false;
  }
  const partes = FORMATO.exec(valor);
  if (
    !partes ||
    !existe(Number(partes[1]), Number(partes[2]), Number(partes[3]))
  ) {
    return false;
  }
  const hoy = hoyEnColombia(ahora);
  // AAAA-MM-DD ordena igual como texto y como fecha.
  return valor <= hoy && valor >= limiteInferior(hoy);
}

/**
 * Tiene 18 años cumplidos según la fecha de hoy en Colombia (cumplirlos hoy
 * cuenta). Solo se evalúa si la fecha ya es válida: si no lo es, devuelve
 * `true` para que salga únicamente el mensaje de la fecha inválida.
 */
export function esMayorDeEdad(
  valor: unknown,
  ahora: Date = new Date(),
): boolean {
  if (!esFechaNacimientoValida(valor, ahora)) {
    return true;
  }
  const limite = restarAnos(
    hoyEnColombia(ahora),
    EDAD_MINIMA_ADMINISTRADOR_ANOS,
  );
  return (valor as string) <= limite;
}
