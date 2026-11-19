import { edadEnColombia } from '../../vuelos/dominio/edad';

/**
 * Reglas puras de la billetera (W1 a W4, X10, X15, J5, O4). El frontend tiene
 * una copia con la misma tabla de casos.
 */
export const RECARGA_MINIMA = 10_000;
export const RECARGA_MAXIMA = 50_000_000;
export const SALDO_MAXIMO = 999_999_999;
export const MAX_TARJETAS_VIGENTES = 5;
export const ANIOS_VENCIMIENTO = 20;
const EDAD_MINIMA = 18;

/** Último día del mes (`AAAA-MM-DD`), con bisiestos. `mes` va de 1 a 12. */
export function ultimoDiaDelMes(anio: number, mes: number): string {
  const dia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Desde el mes actual en Colombia hasta diciembre del año actual + 20. */
export function vencimientoValido(
  anio: number,
  mes: number,
  hoy: string,
): boolean {
  if (!Number.isInteger(anio) || !Number.isInteger(mes)) {
    return false;
  }
  if (mes < 1 || mes > 12) {
    return false;
  }
  const [anioHoy, mesHoy] = hoy.split('-').map(Number);
  const indice = anio * 12 + mes;
  return (
    indice >= anioHoy * 12 + mesHoy &&
    indice <= (anioHoy + ANIOS_VENCIMIENTO) * 12 + 12
  );
}

/** El vencimiento ya pasó (la tarjeta vale hasta el último día de su mes). */
export function vencimientoPasado(anio: number, mes: number, hoy: string) {
  return ultimoDiaDelMes(anio, mes) < hoy;
}

export function montoRecargaValido(monto: unknown): boolean {
  return (
    typeof monto === 'number' &&
    Number.isInteger(monto) &&
    monto >= RECARGA_MINIMA &&
    monto <= RECARGA_MAXIMA
  );
}

/** 0, o un entero dentro del rango de recarga. */
export function saldoInicialValido(saldo: unknown): boolean {
  return saldo === 0 || montoRecargaValido(saldo);
}

/** Cuánto se le puede sumar todavía a la tarjeta, en dígitos enteros. */
export function disponibleParaRecargar(saldo: string): string {
  return (BigInt(SALDO_MAXIMO) - BigInt(saldo)).toString();
}

/** Menor de 18 años a la fecha de Colombia de `ahora`. */
export function esMenor(
  fechaNacimiento: string,
  ahora: Date = new Date(),
): boolean {
  return edadEnColombia(fechaNacimiento, ahora) < EDAD_MINIMA;
}

export function ultimos4(numero: string): string {
  return numero.slice(-4);
}
