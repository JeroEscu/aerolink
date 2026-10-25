import { ErrorCampo } from '../errores/error-api';

/** Reglas puras del lugar de nacimiento (CC1): formato de los códigos y reglas cruzadas. */

export const PAIS_COLOMBIA = 'CO';

const FORMATO_PAIS = /^[A-Z]{2}$/;
const FORMATO_DEPARTAMENTO = /^[0-9]{2}$/;
const FORMATO_MUNICIPIO = /^[0-9]{5}$/;

export const MENSAJE_PAIS_INVALIDO = 'Elige un país de la lista.';
export const MENSAJE_DEPARTAMENTO_FALTA = 'Elige el departamento.';
export const MENSAJE_DEPARTAMENTO_INVALIDO =
  'Elige un departamento de la lista.';
export const MENSAJE_DEPARTAMENTO_EXTRANJERO =
  'Si naciste fuera de Colombia, no elijas departamento.';
export const MENSAJE_MUNICIPIO_FALTA = 'Elige el municipio.';
export const MENSAJE_MUNICIPIO_INVALIDO =
  'Elige un municipio del departamento elegido.';
export const MENSAJE_MUNICIPIO_EXTRANJERO =
  'Si naciste fuera de Colombia, no elijas municipio.';

export interface LugarNacimiento {
  pais?: string | null;
  departamento?: string | null;
  municipio?: string | null;
}

export const esCodigoPaisValido = (v: unknown): v is string =>
  typeof v === 'string' && FORMATO_PAIS.test(v);
export const esCodigoDepartamentoValido = (v: unknown): v is string =>
  typeof v === 'string' && FORMATO_DEPARTAMENTO.test(v);
export const esCodigoMunicipioValido = (v: unknown): v is string =>
  typeof v === 'string' && FORMATO_MUNICIPIO.test(v);

const hay = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

/**
 * Formato y reglas cruzadas, sin consultar la base. Devuelve un error por
 * campo que falla (nombres de campo del DTO). Que el código exista en los
 * catálogos lo comprueba el servicio de ubicaciones.
 */
export function validarReglasLugar(lugar: LugarNacimiento): ErrorCampo[] {
  const errores: ErrorCampo[] = [];
  const { pais, departamento, municipio } = lugar;

  const paisValido = esCodigoPaisValido(pais);
  if (!paisValido) {
    errores.push({ campo: 'paisNacimiento', mensaje: MENSAJE_PAIS_INVALIDO });
  }
  const esColombia = pais === PAIS_COLOMBIA;
  const esExtranjero = paisValido && !esColombia;

  if (hay(departamento)) {
    if (esExtranjero) {
      errores.push({
        campo: 'departamentoNacimiento',
        mensaje: MENSAJE_DEPARTAMENTO_EXTRANJERO,
      });
    } else if (!esCodigoDepartamentoValido(departamento)) {
      errores.push({
        campo: 'departamentoNacimiento',
        mensaje: MENSAJE_DEPARTAMENTO_INVALIDO,
      });
    }
  } else if (esColombia) {
    errores.push({
      campo: 'departamentoNacimiento',
      mensaje: MENSAJE_DEPARTAMENTO_FALTA,
    });
  }

  if (hay(municipio)) {
    if (esExtranjero) {
      errores.push({
        campo: 'municipioNacimiento',
        mensaje: MENSAJE_MUNICIPIO_EXTRANJERO,
      });
    } else if (!esCodigoMunicipioValido(municipio)) {
      errores.push({
        campo: 'municipioNacimiento',
        mensaje: MENSAJE_MUNICIPIO_INVALIDO,
      });
    }
  } else if (esColombia) {
    errores.push({
      campo: 'municipioNacimiento',
      mensaje: MENSAJE_MUNICIPIO_FALTA,
    });
  }

  return errores;
}
