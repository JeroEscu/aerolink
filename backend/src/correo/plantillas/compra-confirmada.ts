import { Clase } from '../../common/enums/clase.enum';
import { formatoPesos } from '../../finanzas/dominio/formato-pesos';
import { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';
import { plantillaBase } from './base';

export interface DatosCompraConfirmada {
  codigo: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: HoraVuelo;
    llegada: HoraVuelo;
  };
  clase: Clase;
  /** Nombre completo de cada pasajero. */
  pasajeros: string[];
  /** Dígitos enteros (DAT-3). Solo va en el correo del comprador (K6). */
  total?: string;
}

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera clase',
};

/** `Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5`. */
const lugarYHora = (verbo: string, h: HoraVuelo): string =>
  `${verbo} el ${h.fecha} a las ${h.hora} · ${h.ciudad}, ${h.zona}`;

/**
 * Correo de una compra confirmada (K6, CFG-4): el código, el vuelo (horas
 * locales con su zona), la clase y los pasajeros. El total solo va si se pasa
 * (el del comprador lo lleva; el de cada viajero, no). Todo el texto se escapa
 * en `plantillaBase`.
 */
export function plantillaCompraConfirmada(datos: DatosCompraConfirmada) {
  const { vuelo } = datos;
  const parrafos = [
    `Código de reserva: ${datos.codigo}`,
    `Vuelo ${vuelo.codigo}: ${vuelo.origen} → ${vuelo.destino}`,
    lugarYHora('Sale', vuelo.salida),
    lugarYHora('Llega', vuelo.llegada),
    `Clase: ${NOMBRE_CLASE[datos.clase]}`,
    `Pasajeros: ${datos.pasajeros.join(', ')}`,
  ];
  if (datos.total !== undefined) {
    parrafos.push(`Total pagado: $ ${formatoPesos(datos.total)}`);
  }
  parrafos.push('El asiento lo eliges en el check-in.');
  return {
    asunto: `Tu compra ${datos.codigo} · Vuelo ${vuelo.codigo} ${vuelo.origen} → ${vuelo.destino}`,
    html: plantillaBase({ titulo: `Tu compra ${datos.codigo}`, parrafos }),
  };
}
