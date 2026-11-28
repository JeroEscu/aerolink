import { normalizarDocumento } from '../../common/validaciones/documento';

/**
 * Documento del check-in (CK13): sin distinguir mayúsculas, tildes ni espacios
 * sobrantes. Reutiliza `normalizarDocumento` (mayúsculas, sin espacios ni
 * guiones) y le quita las marcas diacríticas.
 */
export function normalizarDocumentoCheckin(valor: string): string {
  return normalizarDocumento(valor.normalize('NFD').replace(/\p{M}/gu, ''));
}

/** Compara dos documentos con la regla del check-in. */
export function documentosCoinciden(a: string, b: string): boolean {
  return normalizarDocumentoCheckin(a) === normalizarDocumentoCheckin(b);
}
