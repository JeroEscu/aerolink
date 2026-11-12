import { Clase } from '../../common/enums/clase.enum';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import { formatearPesos } from '../../noticias/plantillas-noticia';
import { plantillaBase } from './base';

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
}

export interface DatosCorreoViajero {
  vuelo: DatosVueloCancelado;
  tiquete: SolucionTiquete;
}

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
