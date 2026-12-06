import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import {
  correoValido,
  errorDeDocumento,
  fechaAIso,
  fechaNacimientoValida,
  Genero,
  generoOtroValido,
  MENSAJE_OBLIGATORIO,
  nombrePersonaValido,
  normalizarDocumento,
  obligatorioSinEspacios,
  TipoDocumento,
} from '../../core/formularios/validadores';
import { ViajeroEntrada } from '../../core/modelos/reserva';
import { Perfil } from '../../core/modelos/perfil';

/*
 * Reglas del formulario de viajeros (R2). Son un espejo de las del backend solo para dar buena
 * experiencia: el backend valida siempre (ARQ-5).
 */

export const MENSAJE_TELEFONO = 'Escribe de 7 a 15 dígitos, con + opcional al inicio.';
export const MENSAJE_DOCUMENTO_REPETIDO = 'Este documento ya está en otro viajero de esta reserva.';
export const MENSAJE_NOMBRE_CONTACTO = 'Escribe de 1 a 120 caracteres.';

const FORMATO_TELEFONO = /^\+?[0-9]{7,15}$/;

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

const MAXIMO_DIGITOS_TELEFONO = 15;

/**
 * Corta el texto al llegar al dígito 16: el «+» inicial y los demás caracteres se conservan y solo
 * se descartan los dígitos de más. El mensaje de formato lo sigue dando `telefonoValido`.
 */
export function recortarTelefono(texto: string): string {
  let digitos = 0;
  let salida = '';
  for (const caracter of texto) {
    if (caracter >= '0' && caracter <= '9') {
      digitos++;
      if (digitos > MAXIMO_DIGITOS_TELEFONO) {
        continue;
      }
    }
    salida += caracter;
  }
  return salida;
}

/** Teléfono de 7 a 15 dígitos con `+` opcional; el campo vacío lo resuelve «obligatorio». */
export const telefonoValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return null;
  }
  return FORMATO_TELEFONO.test(texto) ? null : { telefono: { mensaje: MENSAJE_TELEFONO } };
};

/** Nombre del contacto: de 1 a 120 caracteres. */
export const nombreContactoValido: ValidatorFn = (control) => {
  const largo = [...textoDe(control.value).trim()].length;
  return largo <= 120 ? null : { longitud: { mensaje: MENSAJE_NOMBRE_CONTACTO } };
};

/** Número de documento según el tipo del mismo viajero; sin tipo elegido solo exige que no esté vacío. */
export const documentoDelViajero: ValidatorFn = (control) => {
  const tipo = textoDe(control.parent?.get('tipoDocumento')?.value);
  const valor = textoDe(control.value);
  const mensaje = errorDeDocumento(tipo === '' ? null : (tipo as TipoDocumento), valor);
  if (mensaje === null) {
    return null;
  }
  return mensaje === MENSAJE_OBLIGATORIO ? { required: true } : { documento: { mensaje } };
};

/** «Otro» exige un texto de hasta 40 caracteres; con otro género no se pide. */
export const generoOtroDelViajero: ValidatorFn = (control) => {
  if (control.parent?.get('genero')?.value !== 'OTRO') {
    return null;
  }
  return obligatorioSinEspacios(control) ?? generoOtroValido(control);
};

/**
 * El mismo tipo y número de documento no se repite dentro de la reserva (X13): se marca en los
 * viajeros que vienen después del primero. Correo, teléfono y contacto sí pueden repetirse.
 */
export const documentoNoRepetido: ValidatorFn = (control) => {
  const grupo = control.parent as FormGroup | null;
  const lista = grupo?.parent;
  if (!(lista instanceof FormArray) || grupo === null) {
    return null;
  }
  const documento = normalizarDocumento(textoDe(control.value));
  if (documento === '') {
    return null;
  }
  const clave = (g: AbstractControl) =>
    `${textoDe(g.get('tipoDocumento')?.value)}|${normalizarDocumento(textoDe(g.get('documento')?.value))}`;
  const propia = clave(grupo);
  const indice = lista.controls.indexOf(grupo);
  const repetido = lista.controls.slice(0, indice).some((otro) => clave(otro) === propia);
  return repetido ? { repetido: { mensaje: MENSAJE_DOCUMENTO_REPETIDO } } : null;
};

export type GrupoViajero = ReturnType<typeof crearGrupoViajero>;

/** Un viajero: los 10 campos de B3. `indice` da su nombre a los errores del servidor. */
export function crearGrupoViajero(servidor: ErroresServidor, indice: number) {
  const campo = (nombre: string) => servidor.validador(`viajeros.${indice}.${nombre}`);
  const texto = (nombre: string, validadores: ValidatorFn[] = []) =>
    new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, ...validadores, campo(nombre)],
    });
  return new FormGroup({
    tipoDocumento: new FormControl<TipoDocumento | ''>('', {
      nonNullable: true,
      validators: [Validators.required, campo('tipoDocumento')],
    }),
    documento: new FormControl('', {
      nonNullable: true,
      validators: [documentoDelViajero, documentoNoRepetido, campo('documento')],
    }),
    nombres: texto('nombres', [nombrePersonaValido]),
    apellidos: texto('apellidos', [nombrePersonaValido]),
    fechaNacimiento: new FormControl<Date | null>(null, {
      validators: [Validators.required, fechaNacimientoValida(), campo('fechaNacimiento')],
    }),
    genero: new FormControl<Genero | ''>('', {
      nonNullable: true,
      validators: [Validators.required, campo('genero')],
    }),
    generoOtro: new FormControl('', {
      nonNullable: true,
      validators: [generoOtroDelViajero, campo('generoOtro')],
    }),
    telefono: texto('telefono', [telefonoValido]),
    correo: texto('correo', [correoValido]),
    nombreContacto: texto('nombreContacto', [nombreContactoValido]),
    telefonoContacto: texto('telefonoContacto', [telefonoValido]),
  });
}

/** Los viajeros de la reserva: tantos grupos como pasajeros. */
export function crearViajeros(servidor: ErroresServidor, cantidad: number) {
  return new FormArray(Array.from({ length: cantidad }, (_, i) => crearGrupoViajero(servidor, i)));
}

/** Vuelve a validar los documentos: uno repetido depende de lo que escriban los demás. */
export function revalidarDocumentos(lista: FormArray<GrupoViajero>): void {
  for (const grupo of lista.controls) {
    grupo.controls.documento.updateValueAndValidity({ emitEvent: false });
  }
}

/** El valor de un grupo ya válido, tal como lo espera la API. */
export function viajeroDeGrupo(grupo: GrupoViajero): ViajeroEntrada {
  const v = grupo.getRawValue();
  const entrada: ViajeroEntrada = {
    tipoDocumento: v.tipoDocumento as TipoDocumento,
    documento: normalizarDocumento(v.documento),
    nombres: v.nombres.trim(),
    apellidos: v.apellidos.trim(),
    fechaNacimiento: fechaAIso(v.fechaNacimiento as Date),
    genero: v.genero as Genero,
    telefono: v.telefono.trim(),
    correo: v.correo.trim(),
    nombreContacto: v.nombreContacto.trim(),
    telefonoContacto: v.telefonoContacto.trim(),
  };
  if (v.genero === 'OTRO') {
    entrada.generoOtro = v.generoOtro.trim();
  }
  return entrada;
}

/** `AAAA-MM-DD` a una fecha local a medianoche. */
export function fechaDeIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? null : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Pone en el grupo un viajero ya guardado (al volver con «Editar viajeros»). */
export function ponerViajero(grupo: GrupoViajero, v: ViajeroEntrada): void {
  grupo.patchValue({
    tipoDocumento: v.tipoDocumento,
    documento: v.documento,
    nombres: v.nombres,
    apellidos: v.apellidos,
    fechaNacimiento: fechaDeIso(v.fechaNacimiento),
    genero: v.genero,
    generoOtro: v.generoOtro ?? '',
    telefono: v.telefono,
    correo: v.correo,
    nombreContacto: v.nombreContacto,
    telefonoContacto: v.telefonoContacto,
  });
}

/**
 * «Usar mis datos»: llena del perfil el documento, los nombres, la fecha de nacimiento, el género y
 * el correo. El perfil no tiene teléfono ni contacto: quedan como estén (B3).
 */
export function ponerDatosDelPerfil(grupo: GrupoViajero, p: Perfil): void {
  grupo.patchValue({
    tipoDocumento: p.tipoDocumento,
    documento: p.dni,
    nombres: p.nombres,
    apellidos: p.apellidos,
    fechaNacimiento: fechaDeIso(p.fechaNacimiento),
    genero: p.genero,
    generoOtro: p.generoOtro ?? '',
    correo: p.correo,
  });
}
