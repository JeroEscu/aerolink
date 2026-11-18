import { ValidationErrors, ValidatorFn } from '@angular/forms';
import {
  errorDeVencimiento,
  MENSAJE_ELEGIR_VENCIMIENTO,
} from '../../../core/billetera/reglas-billetera';
import { nombrePersonaValido } from '../../../core/formularios/validadores';

/*
 * Reglas del formulario de registrar tarjeta con los textos de `HU20-V3`. Solo dan respuesta
 * inmediata (ARQ-5): el backend valida siempre.
 */

export const MENSAJE_TIPO = 'Elige si es crédito o débito.';
export const MENSAJE_NUMERO = 'El número debe tener 16 dígitos.';
export const MENSAJE_TITULAR =
  'Escribe de 2 a 60 letras. Solo se admiten tildes, espacios, apóstrofo y guion.';
export const MENSAJE_SALDO_INICIAL = 'El saldo inicial debe estar entre $ 10.000 y $ 50.000.000.';

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

function error(clave: string, mensaje: string): ValidationErrors {
  return { [clave]: { mensaje } };
}

/** Solo los dígitos de un texto («5412 7500» pasa a «54127500»). */
export function digitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

/** Número en grupos de 4 («5412750012349032» pasa a «5412 7500 1234 9032»), máximo 16 dígitos. */
export function agruparNumero(valor: string): string {
  return (
    digitos(valor)
      .slice(0, 16)
      .match(/.{1,4}/g) ?? []
  ).join(' ');
}

export const tipoElegido: ValidatorFn = (control) =>
  control.value === 'CREDITO' || control.value === 'DEBITO' ? null : error('tipo', MENSAJE_TIPO);

export const numeroValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value);
  if (texto.trim() === '') {
    return { required: true };
  }
  return digitos(texto).length === 16 && /^[\d ]+$/.test(texto)
    ? null
    : error('numero', MENSAJE_NUMERO);
};

export const titularValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return { required: true };
  }
  const largo = [...texto].length;
  return largo < 2 || largo > 60 || nombrePersonaValido(control) !== null
    ? error('titular', MENSAJE_TITULAR)
    : null;
};

/** Opcional: vacío vale (empieza en 0); si se escribe, 0 o de 10.000 a 50.000.000. */
export const saldoInicialCampoValido: ValidatorFn = (control) => {
  const entero = digitos(textoDe(control.value));
  if (entero === '') {
    return null;
  }
  const n = Number(entero);
  return n === 0 || (n >= 10_000 && n <= 50_000_000) ? null : error('saldo', MENSAJE_SALDO_INICIAL);
};

/** El vencimiento que el servidor rechazó: vale mientras mes y año sigan siendo esos. */
export interface VencimientoRechazado {
  mes: number | null;
  anio: number | null;
  mensaje: string;
}

/**
 * Validador de los dos selects de vencimiento (se pone en `mes` y en `anio`): el mensaje es uno
 * solo y se muestra bajo los dos.
 */
export function vencimientoValidoEnFormulario(
  hoy: string,
  rechazado: () => VencimientoRechazado | null,
): ValidatorFn {
  return (control) => {
    const grupo = control.parent;
    if (grupo === null) {
      return null;
    }
    const mes = grupo.get('mes')?.value as number | null;
    const anio = grupo.get('anio')?.value as number | null;
    if (mes === null || anio === null) {
      return error('vencimiento', MENSAJE_ELEGIR_VENCIMIENTO);
    }
    const mensaje = errorDeVencimiento(anio, mes, hoy);
    if (mensaje !== null) {
      return error('vencimiento', mensaje);
    }
    const servidor = rechazado();
    return servidor !== null && servidor.mes === mes && servidor.anio === anio
      ? error('servidor', servidor.mensaje)
      : null;
  };
}
