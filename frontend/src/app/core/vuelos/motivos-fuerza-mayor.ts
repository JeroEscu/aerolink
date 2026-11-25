/**
 * Lista fija de motivos de la cancelación por fuerza mayor (E5). Es la copia del navegador de
 * `backend/src/vuelos/dominio/motivos-fuerza-mayor.ts`: si cambia un texto o el orden, cambian las
 * dos (la prueba de cada lado fija la misma tabla). Solo da buena experiencia; el backend valida.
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

/** Motivos en el orden de E5, listos para el selector. */
export const LISTA_MOTIVOS: { codigo: MotivoFuerzaMayor; texto: string }[] = (
  Object.keys(MOTIVOS_FUERZA_MAYOR) as MotivoFuerzaMayor[]
).map((codigo) => ({ codigo, texto: MOTIVOS_FUERZA_MAYOR[codigo] }));

/** Con «Otro» el administrador escribe el motivo: de 10 a 300 caracteres, sin contar los extremos (E5). */
export const OTRO_MOTIVO_MINIMO = 10;
export const OTRO_MOTIVO_MAXIMO = 300;
