/**
 * Lista fija de motivos de la cancelación por fuerza mayor (E5). Es una
 * constante, no una tabla. El frontend tiene una copia en
 * `core/vuelos/motivos-fuerza-mayor.ts` con la misma tabla de prueba; si cambia
 * un texto o el orden, cambian las dos.
 */
export const MOTIVOS_FUERZA_MAYOR = {
  CONDICIONES_METEOROLOGICAS: 'Condiciones meteorológicas adversas',
  FALLA_TECNICA: 'Falla técnica o mantenimiento no programado',
  CIERRE_AEROPUERTO: 'Cierre del aeropuerto o del espacio aéreo',
  ORDEN_AUTORIDAD: 'Orden de una autoridad aeronáutica',
  HUELGA: 'Huelga o paro del personal',
  EMERGENCIA_SEGURIDAD: 'Emergencia de seguridad',
  DESASTRE_NATURAL: 'Desastre natural',
  OTRO: 'Otro',
} as const;

export type MotivoFuerzaMayor = keyof typeof MOTIVOS_FUERZA_MAYOR;

/** Códigos de los motivos, en el orden de E5. */
export const CODIGOS_MOTIVO = Object.keys(
  MOTIVOS_FUERZA_MAYOR,
) as MotivoFuerzaMayor[];

/** Con «Otro» el administrador escribe el motivo: de 10 a 300 caracteres (E5). */
export const OTRO_MOTIVO_MINIMO = 10;
export const OTRO_MOTIVO_MAXIMO = 300;

/**
 * Texto del motivo que sale en la noticia CANCELACION, los correos y el detalle:
 * el de la lista o, con «Otro», el texto escrito (recortado).
 */
export function textoMotivo(
  motivo: MotivoFuerzaMayor,
  otroMotivo?: string | null,
): string {
  if (motivo !== 'OTRO') {
    return MOTIVOS_FUERZA_MAYOR[motivo];
  }
  const texto = otroMotivo?.trim();
  if (!texto) {
    throw new Error('El motivo «Otro» necesita su texto.');
  }
  return texto;
}
