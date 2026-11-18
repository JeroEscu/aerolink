/**
 * Encadenamiento de saldos de una tarjeta (W6, B7). Función pura con enteros
 * exactos (BigInt, DAT-3): los saldos y los montos son cadenas de dígitos.
 */

/**
 * Devuelve el `saldo_posterior` de cada movimiento, en el orden recibido.
 * `deltas` son montos con signo, como cadenas de enteros: positivos suman
 * (RECARGA, REINTEGRO) y negativos restan (PAGO).
 *
 * @param saldo Saldo de la tarjeta ya bloqueada, antes del primer movimiento.
 * @throws Error si el saldo inicial es inválido o si algún saldo posterior
 *   queda negativo (B7: `saldo >= 0`).
 */
export function encadenarSaldos(saldo: string, deltas: string[]): string[] {
  let actual = aEntero(saldo);
  if (actual < 0n) {
    throw new Error('El saldo inicial no puede ser negativo.');
  }
  return deltas.map((delta) => {
    actual += aEntero(delta);
    if (actual < 0n) {
      throw new Error('El saldo de la tarjeta no puede quedar negativo.');
    }
    return actual.toString();
  });
}

function aEntero(valor: string): bigint {
  if (!/^-?[0-9]+$/.test(valor)) {
    throw new Error(`Valor no entero: ${valor}`);
  }
  return BigInt(valor);
}
