import { CorreoParaEnviar } from '../correo/correo.service';
import {
  DatosVueloCancelado,
  SolucionTiquete,
  plantillaFuerzaMayorComprador,
  plantillaFuerzaMayorReservaSinPago,
  plantillaFuerzaMayorViajero,
} from '../correo/plantillas/fuerza-mayor';

/** Tiquete afectado con el correo de su viajero. */
export interface TiqueteAfectado extends SolucionTiquete {
  correoViajero: string;
}

/** Reserva con tiquetes pagados afectada por la cancelación. */
export interface ReservaAfectada {
  codigoReserva: string;
  correoComprador: string;
  /** Últimos 4 dígitos de la tarjeta; solo si algún tiquete se reintegra. */
  tarjetaUltimos4?: string;
  tiquetes: TiqueteAfectado[];
}

export interface DatosCorreosFuerzaMayor {
  vuelo: DatosVueloCancelado;
  reservas: ReservaAfectada[];
  /** Reservas RESERVADA vigentes que se cancelaron (V11). */
  sinPago: { codigoReserva: string; correoComprador: string }[];
}

const mismoCorreo = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Agrupación de los correos de V11 y V12 (Clarificación 5): por cada reserva
 * afectada, uno al comprador con todos sus tiquetes (y la tarjeta con sus
 * últimos 4 dígitos si hay reintegro); por cada tiquete cuyo viajero tiene un
 * correo distinto del comprador (sin distinguir mayúsculas), uno al viajero con
 * su tiquete y sin tarjeta; si coinciden, solo el del comprador. Por cada
 * reserva sin pago cancelada, uno a su comprador.
 */
export function armarCorreos(
  datos: DatosCorreosFuerzaMayor,
): CorreoParaEnviar[] {
  const correos: CorreoParaEnviar[] = [];
  for (const reserva of datos.reservas) {
    const comprador = plantillaFuerzaMayorComprador({
      vuelo: datos.vuelo,
      codigoReserva: reserva.codigoReserva,
      tiquetes: reserva.tiquetes,
      tarjetaUltimos4: reserva.tarjetaUltimos4,
    });
    correos.push({ para: reserva.correoComprador, ...comprador });
    for (const t of reserva.tiquetes) {
      if (
        !t.correoViajero ||
        mismoCorreo(t.correoViajero, reserva.correoComprador)
      ) {
        continue;
      }
      const { correoViajero, ...solucion } = t;
      correos.push({
        para: correoViajero,
        ...plantillaFuerzaMayorViajero({
          vuelo: datos.vuelo,
          tiquete: solucion,
        }),
      });
    }
  }
  for (const r of datos.sinPago) {
    correos.push({
      para: r.correoComprador,
      ...plantillaFuerzaMayorReservaSinPago({
        vuelo: datos.vuelo,
        codigoReserva: r.codigoReserva,
      }),
    });
  }
  return correos;
}
