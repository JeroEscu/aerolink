import { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';
import { plantillaBase } from './base';

/** Línea de los correos de una cancelación cuando había check-in confirmado (CK11, RV17). */
export const LINEA_PASABORDO_ANULADO = 'Tu pasabordo quedó anulado.';

export interface DatosCorreoPasabordo {
  /** Nombre completo del pasajero. */
  pasajero: string;
  codigoReserva: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: HoraVuelo;
  };
  /** Fila y letra, «14C». */
  silla: string;
  /** Salida menos 40 o 60 minutos, en la zona del origen (CK8). */
  horaEmbarque: HoraVuelo;
}

/**
 * Correo del pasabordo (CK8, CK9): un correo por viajero, con el PDF adjunto.
 * Puerta siempre «Por asignar» (E2, CK8). Todo el texto se escapa en
 * `plantillaBase`; el adjunto lo agrega quien envía.
 */
export function plantillaPasabordo(datos: DatosCorreoPasabordo) {
  const { vuelo } = datos;
  const parrafos = [
    `${datos.pasajero}, tu check-in quedó confirmado. Tu pasabordo va adjunto en PDF.`,
    `Código de reserva: ${datos.codigoReserva}`,
    `Vuelo ${vuelo.codigo}: ${vuelo.origen} → ${vuelo.destino}`,
    `Sale el ${vuelo.salida.fecha} a las ${vuelo.salida.hora} · ${vuelo.salida.ciudad}, ${vuelo.salida.zona}`,
    `Silla: ${datos.silla}`,
    `Hora de embarque: ${datos.horaEmbarque.hora} del ${datos.horaEmbarque.fecha} · ${datos.horaEmbarque.ciudad}, ${datos.horaEmbarque.zona}`,
    'Puerta: Por asignar',
  ];
  return {
    asunto: `Tu pasabordo del vuelo ${vuelo.codigo}`,
    html: plantillaBase({
      titulo: `Tu pasabordo del vuelo ${vuelo.codigo}`,
      parrafos,
    }),
  };
}
