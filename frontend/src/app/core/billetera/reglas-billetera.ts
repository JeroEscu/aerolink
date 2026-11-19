/**
 * Copia de presentación de las reglas de la billetera del backend
 * (`backend/src/finanzas/dominio/reglas-billetera.ts`), solo para dar respuesta inmediata en los
 * formularios (ARQ-5): el backend valida siempre. La prueba usa la misma tabla de casos que la del
 * backend (plan 016 §4). `hoy` es la fecha de Colombia como `AAAA-MM-DD`. El dinero de la API
 * llega como cadena de dígitos enteros.
 */
export const RECARGA_MINIMA = 10_000;
export const RECARGA_MAXIMA = 50_000_000;
export const SALDO_MAXIMO = 999_999_999;
export const MAX_TARJETAS_VIGENTES = 5;
export const ANIOS_VENCIMIENTO = 20;

export const MENSAJE_ELEGIR_VENCIMIENTO = 'Elige el mes y el año de vencimiento.';
export const MENSAJE_TARJETA_VENCIDA =
  'La tarjeta ya está vencida. Elige un mes y un año que no hayan pasado.';
export const mensajeAnioMaximo = (anioMaximo: number): string =>
  `Elige un año hasta ${anioMaximo}.`;

const anioDe = (hoy: string): number => Number(hoy.slice(0, 4));
const mesDe = (hoy: string): number => Number(hoy.slice(5, 7));

/** Último año elegible del vencimiento: el actual + 20. */
export function anioMaximoVencimiento(hoy: string): number {
  return anioDe(hoy) + ANIOS_VENCIMIENTO;
}

/** Último día del mes (`AAAA-MM-DD`), con bisiestos. `mes` va de 1 a 12. */
export function ultimoDiaDelMes(anio: number, mes: number): string {
  const dia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Desde el mes actual en Colombia hasta diciembre del año actual + 20. */
export function vencimientoValido(anio: number, mes: number, hoy: string): boolean {
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return false;
  }
  const indice = anio * 12 + mes;
  return (
    indice >= anioDe(hoy) * 12 + mesDe(hoy) && indice <= (anioDe(hoy) + ANIOS_VENCIMIENTO) * 12 + 12
  );
}

/** Mensaje del vencimiento elegido (los de `HU20-V3`), o null si vale. */
export function errorDeVencimiento(anio: number, mes: number, hoy: string): string | null {
  if (vencimientoValido(anio, mes, hoy)) {
    return null;
  }
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return MENSAJE_ELEGIR_VENCIMIENTO;
  }
  return anio > anioDe(hoy)
    ? mensajeAnioMaximo(anioMaximoVencimiento(hoy))
    : MENSAJE_TARJETA_VENCIDA;
}

/** El vencimiento ya pasó (la tarjeta vale hasta el último día de su mes). */
export function vencimientoPasado(anio: number, mes: number, hoy: string): boolean {
  return ultimoDiaDelMes(anio, mes) < hoy;
}

/** Monto de recarga: entero dentro del rango. */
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

export function ultimos4(numero: string): string {
  return numero.slice(-4);
}
