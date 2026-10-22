import { HttpErrorResponse } from '@angular/common/http';

/** Cuerpo de error de la API. */
export interface ErrorApi {
  estadoHttp: number;
  codigo: string;
  mensaje: string;
  errores?: { campo: string; mensaje: string }[];
  ruta: string;
  fecha: string;
}

export const MENSAJE_SIN_CONEXION = 'No hay conexión con el servidor.';
export const MENSAJE_GENERICO = 'Ocurrió un error inesperado. Inténtalo de nuevo.';

function cuerpoDeError(err: unknown): Partial<ErrorApi> | null {
  if (err instanceof HttpErrorResponse && err.error && typeof err.error === 'object') {
    return err.error as Partial<ErrorApi>;
  }
  return null;
}

/** Mensaje en español para mostrar al usuario a partir de un error de HTTP. */
export function mensajeDeError(err: unknown): string {
  if (err instanceof HttpErrorResponse && err.status === 0) {
    return MENSAJE_SIN_CONEXION;
  }
  const mensaje = cuerpoDeError(err)?.mensaje;
  return typeof mensaje === 'string' && mensaje.trim() !== '' ? mensaje : MENSAJE_GENERICO;
}

/** Errores por campo de una respuesta de validación (vacío si no los hay). */
export function erroresDeCampo(err: unknown): { campo: string; mensaje: string }[] {
  const errores = cuerpoDeError(err)?.errores;
  return Array.isArray(errores) ? errores : [];
}

/** Código de error de la API (p. ej. `ARCHIVO_INVALIDO`), o null si la respuesta no lo trae. */
export function codigoDeError(err: unknown): string | null {
  const codigo = cuerpoDeError(err)?.codigo;
  return typeof codigo === 'string' ? codigo : null;
}
