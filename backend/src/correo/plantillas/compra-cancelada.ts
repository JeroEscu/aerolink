import { formatoPesos } from '../../finanzas/dominio/formato-pesos';
import { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';
import { plantillaBase } from './base';
import { LINEA_PASABORDO_ANULADO } from './pasabordo';

export interface DatosCompraCancelada {
  codigo: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: HoraVuelo;
  };
  /** Nombre completo de cada pasajero. */
  pasajeros: string[];
  /** Solo en el correo del comprador (L3, clarificación 2). */
  reintegro?: {
    /** Dígitos enteros (DAT-3). */
    monto: string;
    tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
  };
  /** Había un check-in confirmado que la cancelación anuló (CK11): agrega la línea. */
  pasabordoAnulado?: boolean;
}

const NOMBRE_TARJETA = { CREDITO: 'Crédito', DEBITO: 'Débito' } as const;

/**
 * Correo de una compra cancelada por el cliente (L3, CFG-4): código, vuelo con
 * la salida en hora del origen y pasajeros. El reintegro (monto y tarjeta) solo
 * va en el del comprador. Todo el texto se escapa en `plantillaBase`.
 */
export function plantillaCompraCancelada(datos: DatosCompraCancelada) {
  const { vuelo } = datos;
  const s = vuelo.salida;
  const parrafos = [
    `La compra ${datos.codigo} fue cancelada.`,
    `Vuelo ${vuelo.codigo}: ${vuelo.origen} → ${vuelo.destino}`,
    `Sale el ${s.fecha} a las ${s.hora} · ${s.ciudad}, ${s.zona}`,
    `Pasajeros: ${datos.pasajeros.join(', ')}`,
  ];
  if (datos.pasabordoAnulado) {
    parrafos.push(LINEA_PASABORDO_ANULADO);
  }
  if (datos.reintegro) {
    const { monto, tarjeta } = datos.reintegro;
    parrafos.push(
      `Reintegramos $${formatoPesos(monto)} a ${NOMBRE_TARJETA[tarjeta.tipo]} •••• ${tarjeta.ultimos4}.`,
    );
  }
  return {
    asunto: `Compra ${datos.codigo} cancelada`,
    html: plantillaBase({
      titulo: `Compra ${datos.codigo} cancelada`,
      parrafos,
    }),
  };
}
