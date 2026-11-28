import { DateTime } from 'luxon';
import { Clase } from '../../common/enums/clase.enum';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import { TipoTarjeta } from '../../common/enums/tipo-tarjeta.enum';
import { formatearPesos } from '../../noticias/plantillas-noticia';
import { plantillaBase } from './base';
import { LINEA_PASABORDO_ANULADO } from './pasabordo';

/** Vuelo de la cancelación, tal como lo cuentan todos los correos de V11 y V12. */
export interface DatosVueloCancelado {
  codigoVuelo: number;
  origen: string;
  destino: string;
  /** Texto de la salida con zona, por ejemplo «Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5». */
  salida: string;
  motivo: string;
}

/** Solución de un tiquete afectado (V10). */
export interface SolucionTiquete {
  /** Nombre completo del viajero. */
  viajero: string;
  clase: Clase;
  tipo: TipoResolucion;
  /** REPROGRAMAR y REUBICAR. */
  vueloNuevo?: {
    codigo: number;
    origen: string;
    destino: string;
    /** Texto de la salida con zona del vuelo nuevo. */
    salida: string;
    /** Código de la reserva nueva en la que quedó el tiquete. */
    codigoReserva: string;
  };
  /** REINTEGRAR: dígitos del monto (DAT-3). */
  monto?: string;
}

export interface DatosCorreoComprador {
  vuelo: DatosVueloCancelado;
  /** Código de la reserva afectada. */
  codigoReserva: string;
  tiquetes: SolucionTiquete[];
  /** Últimos 4 dígitos de la tarjeta del reintegro; solo si algún tiquete se reintegra. */
  tarjetaUltimos4?: string;
  /** Reembolso del sistema por plazo vencido (E7): antepone el aviso de que no se eligió a tiempo. */
  automatico?: boolean;
}

export interface DatosCorreoViajero {
  vuelo: DatosVueloCancelado;
  tiquete: SolucionTiquete;
  /** Reembolso del sistema por plazo vencido (E7). */
  automatico?: boolean;
}

export const AVISO_AUTOMATICO_COMPRADOR =
  'No se eligió una solución a tiempo, así que reembolsamos tu compra.';
export const AVISO_AUTOMATICO_VIAJERO =
  'No se eligió una solución a tiempo, así que reembolsamos tu tiquete.';

export interface DatosCorreoReservaSinPago {
  vuelo: DatosVueloCancelado;
  codigoReserva: string;
}

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'económica',
  [Clase.PRIMERA]: 'primera clase',
};

function rutaDe(origen: string, destino: string): string {
  return `${origen} → ${destino}`;
}

function encabezado(vuelo: DatosVueloCancelado): string[] {
  return [
    `El vuelo ${vuelo.codigoVuelo} (${rutaDe(vuelo.origen, vuelo.destino)}) fue cancelado por fuerza mayor.`,
    vuelo.salida,
    `Motivo: ${vuelo.motivo}`,
  ];
}

/** La línea del pasabordo anulado (CK11), solo si había check-in confirmado. */
function lineaPasabordo(anulado: boolean | undefined): string[] {
  return anulado ? [LINEA_PASABORDO_ANULADO] : [];
}

/** Línea de un tiquete: pasajero, clase y su solución. Sin datos de la tarjeta. */
function lineaTiquete(t: SolucionTiquete): string {
  const quien = `${t.viajero} (${NOMBRE_CLASE[t.clase]})`;
  if (t.tipo === TipoResolucion.REINTEGRAR) {
    return `${quien}: reintegro de ${formatearPesos(t.monto ?? 0)}.`;
  }
  const v = t.vueloNuevo;
  const verbo =
    t.tipo === TipoResolucion.REPROGRAMAR ? 'reprogramado' : 'reubicado';
  if (!v) {
    return `${quien}: ${verbo}.`;
  }
  return `${quien}: ${verbo} al vuelo ${v.codigo} (${rutaDe(v.origen, v.destino)}). ${v.salida}. Código de la reserva nueva: ${v.codigoReserva}.`;
}

/**
 * Correo al comprador (V12, Clarificación 5): uno por reserva afectada, con la
 * solución de todos sus tiquetes, el motivo y, si hay reintegro, la tarjeta con
 * sus últimos 4 dígitos.
 */
export function plantillaFuerzaMayorComprador(datos: DatosCorreoComprador) {
  const titulo = `Cancelamos el vuelo ${datos.vuelo.codigoVuelo} por fuerza mayor`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    ...(datos.automatico ? [AVISO_AUTOMATICO_COMPRADOR] : []),
    `Esto cambia tu reserva ${datos.codigoReserva}:`,
    ...datos.tiquetes.map(lineaTiquete),
  ];
  if (datos.tarjetaUltimos4) {
    parrafos.push(
      `El dinero de los reintegros vuelve a tu tarjeta •••• ${datos.tarjetaUltimos4}.`,
    );
  }
  parrafos.push('Lamentamos el inconveniente.');
  return { asunto: titulo, html: plantillaBase({ titulo, parrafos }) };
}

/**
 * Correo al viajero cuyo correo difiere del comprador (V12): solo su tiquete
 * y el monto, sin datos de la tarjeta.
 */
export function plantillaFuerzaMayorViajero(datos: DatosCorreoViajero) {
  const titulo = `Cancelamos el vuelo ${datos.vuelo.codigoVuelo} por fuerza mayor`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    ...(datos.automatico ? [AVISO_AUTOMATICO_VIAJERO] : []),
    'Esto cambia tu tiquete:',
    lineaTiquete(datos.tiquete),
    'Lamentamos el inconveniente.',
  ];
  return { asunto: titulo, html: plantillaBase({ titulo, parrafos }) };
}

/**
 * Correo al comprador de una reserva sin pago cancelada (V11): ruta, salida,
 * motivo y código de la reserva, sin dinero.
 */
export function plantillaFuerzaMayorReservaSinPago(
  datos: DatosCorreoReservaSinPago,
) {
  const titulo = `Cancelamos tu reserva ${datos.codigoReserva}`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    `Tu reserva ${datos.codigoReserva}, que aún no estaba pagada, quedó cancelada.`,
    'Lamentamos el inconveniente.',
  ];
  return { asunto: titulo, html: plantillaBase({ titulo, parrafos }) };
}

/* ---------- Fuerza mayor elegida por el cliente (feature 020, E8) ---------- */

const NOMBRE_TARJETA: Record<TipoTarjeta, string> = {
  [TipoTarjeta.CREDITO]: 'Crédito',
  [TipoTarjeta.DEBITO]: 'Débito',
};

/** «DD/MM/AAAA a las HH:MM», en la hora de Colombia (E8). */
export function textoPlazoColombia(plazo: Date): string {
  const fecha = DateTime.fromJSDate(plazo, { zone: 'America/Bogota' });
  return `${fecha.toFormat('dd/MM/yyyy')} a las ${fecha.toFormat('HH:mm')}`;
}

export interface DatosAvisoSolucion {
  vuelo: DatosVueloCancelado;
  codigoReserva: string;
  viajeros: { viajero: string; clase: Clase }[];
  plazo: Date;
  /** Enlace a `/mis-viajes/<id>/solucion`. */
  enlace: string;
  /** Algún tiquete de la compra tenía check-in confirmado (CK11). */
  pasabordoAnulado?: boolean;
}

/**
 * Correo 1 (E8): al comprador de cada reserva pendiente. Vuelo cancelado, motivo,
 * viajeros con su clase, plazo en hora de Colombia y el enlace a la página donde
 * elige la solución.
 */
export function plantillaFuerzaMayorAvisoSolucion(datos: DatosAvisoSolucion) {
  const titulo = `Tu vuelo ${datos.vuelo.codigoVuelo} fue cancelado: elige qué hacemos con tu compra ${datos.codigoReserva}`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    ...lineaPasabordo(datos.pasabordoAnulado),
    `Viajeros de tu compra ${datos.codigoReserva}:`,
    ...datos.viajeros.map((v) => `${v.viajero} (${NOMBRE_CLASE[v.clase]})`),
    `Tienes hasta el ${textoPlazoColombia(datos.plazo)} (hora de Colombia) para elegir la solución de cada viajero.`,
    'Si no eliges antes del plazo, reembolsaremos todo a la tarjeta del pago.',
  ];
  return {
    asunto: titulo,
    html: plantillaBase({
      titulo,
      parrafos,
      enlace: { texto: 'Elegir la solución', url: datos.enlace },
    }),
  };
}

/**
 * Correo 2 (E8): al viajero que no es el comprador. Informativo, sin enlace, sin
 * plazo y sin el nombre del comprador.
 */
export function plantillaFuerzaMayorInformativoViajero(datos: {
  vuelo: DatosVueloCancelado;
  /** El tiquete del viajero tenía check-in confirmado (CK11). */
  pasabordoAnulado?: boolean;
}) {
  const titulo = `Tu vuelo ${datos.vuelo.codigoVuelo} fue cancelado`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    ...lineaPasabordo(datos.pasabordoAnulado),
    'Quien hizo la compra elegirá la solución; te avisaremos por correo.',
  ];
  return { asunto: titulo, html: plantillaBase({ titulo, parrafos }) };
}

export interface DatosReembolsoInmediatoComprador {
  vuelo: DatosVueloCancelado;
  codigoReserva: string;
  /** Dígitos enteros (DAT-3): suma de los tiquetes reembolsados. */
  monto: string;
  tarjeta: { tipo: TipoTarjeta; ultimos4: string };
  /** Algún tiquete de la compra tenía check-in confirmado (CK11). */
  pasabordoAnulado?: boolean;
}

/**
 * Correo 3, versión sin ventana (E7, E8): al comprador cuando el vuelo se
 * cancela cuando ya no queda tiempo para elegir y se reembolsa de inmediato.
 */
export function plantillaFuerzaMayorReembolsoInmediatoComprador(
  datos: DatosReembolsoInmediatoComprador,
) {
  const titulo = `Cancelamos el vuelo ${datos.vuelo.codigoVuelo} y reembolsamos tu compra ${datos.codigoReserva}`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    ...lineaPasabordo(datos.pasabordoAnulado),
    `Reembolsamos ${formatearPesos(datos.monto)} a ${NOMBRE_TARJETA[datos.tarjeta.tipo]} •••• ${datos.tarjeta.ultimos4}. Lamentamos los inconvenientes`,
  ];
  return { asunto: titulo, html: plantillaBase({ titulo, parrafos }) };
}

/**
 * Correo 3, versión sin ventana (E8): al viajero que no es el comprador. Sin
 * monto ni tarjeta.
 */
export function plantillaFuerzaMayorReembolsoInmediatoViajero(datos: {
  vuelo: DatosVueloCancelado;
  /** El tiquete del viajero tenía check-in confirmado (CK11). */
  pasabordoAnulado?: boolean;
}) {
  const titulo = `Cancelamos el vuelo ${datos.vuelo.codigoVuelo} y reembolsamos tu tiquete`;
  const parrafos = [
    ...encabezado(datos.vuelo),
    ...lineaPasabordo(datos.pasabordoAnulado),
    'Reembolsamos tu tiquete. Lamentamos los inconvenientes',
  ];
  return { asunto: titulo, html: plantillaBase({ titulo, parrafos }) };
}
