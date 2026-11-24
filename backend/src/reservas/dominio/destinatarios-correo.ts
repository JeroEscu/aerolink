export interface DestinatariosCompra {
  /** La dirección del comprador, tal como la guardó. */
  comprador: string;
  /** Direcciones de los viajeros, sin repetidos y sin la del comprador. */
  viajeros: string[];
}

const normal = (correo: string): string => correo.trim().toLowerCase();

/**
 * Destinatarios de los correos de una compra (K6, L3): las direcciones se
 * comparan en minúsculas y sin espacios; cada una recibe un solo correo y, si
 * coincide con la del comprador, el del comprador. Función pura.
 */
export function destinatariosCompra(
  correoComprador: string,
  correosViajeros: string[],
): DestinatariosCompra {
  const vistos = new Set([normal(correoComprador)]);
  const viajeros: string[] = [];
  for (const c of correosViajeros) {
    if (!vistos.has(normal(c))) {
      vistos.add(normal(c));
      viajeros.push(c);
    }
  }
  return { comprador: correoComprador, viajeros };
}
