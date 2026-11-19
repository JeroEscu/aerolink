import { Clase } from '../../common/enums/clase.enum';
import { formatoPesos } from '../../finanzas/dominio/formato-pesos';
import { HoraVuelo, fechaHoraColombia } from '../../vuelos/dominio/hora-vuelo';
import { plantillaBase } from './base';

export interface DatosReservaConfirmada {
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
  /** Dígitos enteros (DAT-3). */
  total: string;
  /** Instante en que vence la reserva; se muestra en hora de Colombia. */
  vencimiento: Date;
}

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera clase',
};

/** `Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5`. */
const lugarYHora = (verbo: string, h: HoraVuelo): string =>
  `${verbo} el ${h.fecha} a las ${h.hora} · ${h.ciudad}, ${h.zona}`;

/**
 * Correo de una reserva confirmada (J9, X14): solo al comprador, con el código,
 * el vuelo (horas locales con su zona), la clase, los pasajeros, el total y el
 * plazo de pago en hora de Colombia. Una reserva por correo.
 */
export function plantillaReservaConfirmada(datos: DatosReservaConfirmada) {
  const { vuelo } = datos;
  const [fecha, hora] = fechaHoraColombia(datos.vencimiento).split(' ');
  const titulo = `Tu reserva ${datos.codigo}`;
  const parrafos = [
    `Código de reserva: ${datos.codigo}`,
    `Vuelo ${vuelo.codigo}: ${vuelo.origen} → ${vuelo.destino}`,
    lugarYHora('Sale', vuelo.salida),
    lugarYHora('Llega', vuelo.llegada),
    `Clase: ${NOMBRE_CLASE[datos.clase]}`,
    `Pasajeros: ${datos.pasajeros.join(', ')}`,
    `Total de la reserva: $ ${formatoPesos(datos.total)}`,
    `Paga antes del ${fecha} a las ${hora} (hora de Colombia).`,
    'Si no pagas antes de esa fecha, la reserva vence y los cupos se liberan.',
  ];
  return {
    asunto: `Tu reserva ${datos.codigo} · Vuelo ${vuelo.codigo} ${vuelo.origen} → ${vuelo.destino}`,
    html: plantillaBase({ titulo, parrafos }),
  };
}
