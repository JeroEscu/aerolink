import {
  RECOMENDACION_CORREO_DIAS,
  RECOMENDACION_INACTIVIDAD_HORAS,
  RECOMENDACION_PAUSA_COMPRA_DIAS,
} from '../constantes-recomendaciones';

/**
 * Condiciones del correo de recomendaciones (RC4, RV16, P4a, P8a). Función pura:
 * la tarea lee los hechos de la base y aquí se decide. Solo lo envía la tarea
 * interna; ninguna otra vía llama a esto.
 */

export interface HechosCorreo {
  ahora: Date;
  /** Solo los clientes ACTIVOS reciben el correo (RV16). */
  clienteActivo: boolean;
  /** La última recomendación guardada: ya se envió o ya se vio (P4a). */
  ultimaNotificada: boolean;
  ultimaVista: boolean;
  fechaUltimaActividad: Date;
  /** Fecha del pago de la reserva pagada más reciente, aunque se cancelara (P8a). */
  fechaUltimoPago: Date | null;
  /** Fecha del último correo de recomendaciones enviado al cliente. */
  fechaUltimoCorreo: Date | null;
  /** Vuelos válidos hoy (P2a), sin los ya enviados en el último correo. */
  vuelosNuevosParaCorreo: number;
}

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** `true` si pasó estrictamente más de `limiteMs` entre `desde` y `ahora`. */
function hacePasadoMasDe(desde: Date, ahora: Date, limiteMs: number): boolean {
  return ahora.getTime() - desde.getTime() > limiteMs;
}

/**
 * Todas las condiciones a la vez: ACTIVO, la última recomendación sin enviar y
 * sin ver, más de 24 h sin actividad, sin pagos en 7 días, sin correo de
 * recomendaciones en 7 días y al menos un vuelo que no estaba en el último correo.
 */
export function debeEnviarCorreo(hechos: HechosCorreo): boolean {
  if (!hechos.clienteActivo) {
    return false;
  }
  if (hechos.ultimaNotificada || hechos.ultimaVista) {
    return false;
  }
  if (
    !hacePasadoMasDe(
      hechos.fechaUltimaActividad,
      hechos.ahora,
      RECOMENDACION_INACTIVIDAD_HORAS * HORA,
    )
  ) {
    return false;
  }
  if (
    hechos.fechaUltimoPago !== null &&
    !hacePasadoMasDe(
      hechos.fechaUltimoPago,
      hechos.ahora,
      RECOMENDACION_PAUSA_COMPRA_DIAS * DIA,
    )
  ) {
    return false;
  }
  if (
    hechos.fechaUltimoCorreo !== null &&
    !hacePasadoMasDe(
      hechos.fechaUltimoCorreo,
      hechos.ahora,
      RECOMENDACION_CORREO_DIAS * DIA,
    )
  ) {
    return false;
  }
  return hechos.vuelosNuevosParaCorreo > 0;
}

/**
 * Vuelos válidos que no estaban en el último correo enviado, en el mismo orden.
 * Sin correo anterior, todos son nuevos.
 */
export function vuelosNuevosParaCorreo(
  validos: readonly number[],
  ultimoCorreo: readonly number[],
): number[] {
  const enviados = new Set(ultimoCorreo);
  return validos.filter((codigo) => !enviados.has(codigo));
}
