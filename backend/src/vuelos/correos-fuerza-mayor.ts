import { Clase } from '../common/enums/clase.enum';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { CorreoParaEnviar } from '../correo/correo.service';
import {
  DatosVueloCancelado,
  SolucionTiquete,
  plantillaFuerzaMayorAvisoSolucion,
  plantillaFuerzaMayorComprador,
  plantillaFuerzaMayorInformativoViajero,
  plantillaFuerzaMayorReembolsoInmediatoComprador,
  plantillaFuerzaMayorReembolsoInmediatoViajero,
  plantillaFuerzaMayorReservaSinPago,
  plantillaFuerzaMayorViajero,
} from '../correo/plantillas/fuerza-mayor';
import { destinatariosCompra } from '../reservas/dominio/destinatarios-correo';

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
  /** Reembolso del sistema por plazo vencido (E7, E8). */
  automatico?: boolean;
}

const mismoCorreo = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const esDeLaLista = (correo: string, lista: string[] | undefined): boolean =>
  (lista ?? []).some((c) => mismoCorreo(c, correo));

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
      automatico: datos.automatico,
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
          automatico: datos.automatico,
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

/* ---------- Cancelación del administrador (feature 020, E8) ---------- */

/** Reserva pagada que queda pendiente de solución (con ventana): correos 1 y 2. */
export interface ReservaPendienteAvisada {
  idReserva: string;
  codigoReserva: string;
  correoComprador: string;
  viajeros: { viajero: string; clase: Clase; correo: string }[];
  plazo: Date;
  /** Algún tiquete de la compra tenía check-in confirmado, ya anulado (CK11). */
  pasabordoAnulado?: boolean;
  /** Correos de los viajeros cuyo tiquete tenía check-in confirmado. */
  correosPasabordoAnulado?: string[];
}

/** Reserva reembolsada de inmediato (sin ventana): correo 3. */
export interface ReservaReembolsadaInmediato {
  codigoReserva: string;
  correoComprador: string;
  /** Dígitos enteros (DAT-3). */
  monto: string;
  tarjeta: { tipo: TipoTarjeta; ultimos4: string };
  correosViajeros: string[];
  /** Algún tiquete de la compra tenía check-in confirmado, ya anulado (CK11). */
  pasabordoAnulado?: boolean;
  /** Correos de los viajeros cuyo tiquete tenía check-in confirmado. */
  correosPasabordoAnulado?: string[];
}

export interface DatosCorreosCancelacion {
  vuelo: DatosVueloCancelado;
  /** `FRONTEND_URL` sin barra final. */
  urlBase: string;
  pendientes: ReservaPendienteAvisada[];
  reembolsadas: ReservaReembolsadaInmediato[];
  /** Reservas RESERVADA vigentes que se cancelaron (V11). */
  sinPago: { codigoReserva: string; correoComprador: string }[];
}

/**
 * Correos de la cancelación del administrador (E8), después del COMMIT:
 * - Con ventana: el aviso con enlace (1) al comprador de cada reserva pendiente
 *   y el informativo (2) a cada viajero con otro correo; sin enlace ni nombre
 *   del comprador.
 * - Sin ventana: solo el del reembolso (3), sin el 1 ni el 2 (clarificación 4):
 *   al comprador con monto y tarjeta, a cada viajero sin ellos.
 * - V11 a cada comprador de una reserva sin pagar cancelada.
 * Cada dirección recibe un solo correo de su tipo; si el viajero tiene la
 * dirección del comprador, solo el del comprador (sin distinguir mayúsculas).
 */
export function armarCorreosCancelacion(
  datos: DatosCorreosCancelacion,
): CorreoParaEnviar[] {
  const correos: CorreoParaEnviar[] = [];
  const informados = new Set<string>();
  const nuevo = (correo: string): boolean => {
    const llave = correo.trim().toLowerCase();
    if (llave === '' || informados.has(llave)) {
      return false;
    }
    informados.add(llave);
    return true;
  };

  for (const r of datos.pendientes) {
    correos.push({
      para: r.correoComprador,
      ...plantillaFuerzaMayorAvisoSolucion({
        vuelo: datos.vuelo,
        codigoReserva: r.codigoReserva,
        viajeros: r.viajeros.map((v) => ({
          viajero: v.viajero,
          clase: v.clase,
        })),
        plazo: r.plazo,
        enlace: `${datos.urlBase}/mis-viajes/${r.idReserva}/solucion`,
        pasabordoAnulado: r.pasabordoAnulado,
      }),
    });
    const { viajeros } = destinatariosCompra(
      r.correoComprador,
      r.viajeros.map((v) => v.correo).filter((c) => c.trim() !== ''),
    );
    for (const correo of viajeros) {
      if (nuevo(correo)) {
        correos.push({
          para: correo,
          ...plantillaFuerzaMayorInformativoViajero({
            vuelo: datos.vuelo,
            pasabordoAnulado: esDeLaLista(correo, r.correosPasabordoAnulado),
          }),
        });
      }
    }
  }

  const reembolsados = new Set<string>();
  const nuevoReembolso = (correo: string): boolean => {
    const llave = correo.trim().toLowerCase();
    if (llave === '' || reembolsados.has(llave)) {
      return false;
    }
    reembolsados.add(llave);
    return true;
  };
  for (const r of datos.reembolsadas) {
    correos.push({
      para: r.correoComprador,
      ...plantillaFuerzaMayorReembolsoInmediatoComprador({
        vuelo: datos.vuelo,
        codigoReserva: r.codigoReserva,
        monto: r.monto,
        tarjeta: r.tarjeta,
        pasabordoAnulado: r.pasabordoAnulado,
      }),
    });
    const { viajeros } = destinatariosCompra(
      r.correoComprador,
      r.correosViajeros.filter((c) => c.trim() !== ''),
    );
    for (const correo of viajeros) {
      if (nuevoReembolso(correo)) {
        correos.push({
          para: correo,
          ...plantillaFuerzaMayorReembolsoInmediatoViajero({
            vuelo: datos.vuelo,
            pasabordoAnulado: esDeLaLista(correo, r.correosPasabordoAnulado),
          }),
        });
      }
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
