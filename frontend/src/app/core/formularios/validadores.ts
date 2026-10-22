import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/*
 * Espejo de las reglas del backend solo para la experiencia de la persona:
 * el backend valida siempre. Cada error propio lleva su `mensaje` en español.
 */

export type TipoDocumento = 'CEDULA_CIUDADANIA' | 'TARJETA_IDENTIDAD' | 'PASAPORTE' | 'OTRO';
export type Genero = 'FEMENINO' | 'MASCULINO' | 'NO_BINARIO' | 'PREFIERO_NO_DECIRLO' | 'OTRO';

export const TIPOS_DOCUMENTO: { valor: TipoDocumento; nombre: string; abreviatura: string }[] = [
  { valor: 'CEDULA_CIUDADANIA', nombre: 'Cédula de ciudadanía', abreviatura: 'C.C.' },
  { valor: 'TARJETA_IDENTIDAD', nombre: 'Tarjeta de identidad', abreviatura: 'T.I.' },
  { valor: 'PASAPORTE', nombre: 'Pasaporte', abreviatura: 'Pasaporte' },
  { valor: 'OTRO', nombre: 'Otro', abreviatura: 'Otro' },
];

export const GENEROS: { valor: Genero; nombre: string }[] = [
  { valor: 'FEMENINO', nombre: 'Femenino' },
  { valor: 'MASCULINO', nombre: 'Masculino' },
  { valor: 'NO_BINARIO', nombre: 'No binario' },
  { valor: 'PREFIERO_NO_DECIRLO', nombre: 'Prefiero no decirlo' },
  { valor: 'OTRO', nombre: 'Otro' },
];

export const MENSAJE_OBLIGATORIO = 'Este campo es obligatorio.';
export const MENSAJE_FECHA_FUTURA = 'La fecha de nacimiento no puede ser futura.';
export const MENSAJE_FECHA_ANTIGUA = 'La fecha de nacimiento no puede ser de hace más de 120 años.';

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

function error(clave: string, mensaje: string): ValidationErrors {
  return { [clave]: { mensaje } };
}

/** Primer mensaje de error de un conjunto de errores (null si no hay). */
export function mensajeDeErrores(errores: ValidationErrors | null): string | null {
  if (errores === null) {
    return null;
  }
  // Una fecha mal escrita llega como valor vacío: se avisa del formato, no de que falta.
  if (errores['matDatepickerParse']) {
    return 'Escribe la fecha como dd/mm/aaaa.';
  }
  if (errores['required']) {
    return MENSAJE_OBLIGATORIO;
  }
  // Errores propios y del servidor: llevan su `mensaje`.
  for (const valor of Object.values(errores)) {
    const mensaje = (valor as { mensaje?: unknown } | null)?.mensaje;
    if (typeof mensaje === 'string') {
      return mensaje;
    }
  }
  if (errores['matDatepickerMax']) {
    return MENSAJE_FECHA_FUTURA;
  }
  if (errores['matDatepickerMin']) {
    return MENSAJE_FECHA_ANTIGUA;
  }
  return 'El valor no es válido.';
}

/** Obligatorio con espacios recortados: «   » cuenta como vacío. */
export const obligatorioSinEspacios: ValidatorFn = (control) =>
  textoDe(control.value).trim() === '' ? { required: true } : null;

// --- documento ---

/** Mayúsculas y sin espacios ni guiones (así lo guarda el backend). */
export function normalizarDocumento(valor: string): string {
  return valor.replace(/[\s-]/g, '').toUpperCase();
}

const REGLAS_DOCUMENTO: Record<TipoDocumento, { patron: RegExp; mensaje: string }> = {
  CEDULA_CIUDADANIA: {
    patron: /^\d{6,10}$/,
    mensaje: 'La cédula debe tener de 6 a 10 dígitos, sin letras.',
  },
  TARJETA_IDENTIDAD: {
    patron: /^\d{10,11}$/,
    mensaje: 'La tarjeta de identidad debe tener 10 u 11 dígitos, sin letras.',
  },
  PASAPORTE: {
    patron: /^[A-Z0-9]{6,9}$/,
    mensaje: 'El pasaporte debe tener de 6 a 9 letras o números.',
  },
  OTRO: {
    patron: /^[A-Z0-9]{5,20}$/,
    mensaje: 'El documento debe tener de 5 a 20 letras o números.',
  },
};

/** Mensaje de error del número de documento según su tipo (null si es válido). */
export function errorDeDocumento(tipo: TipoDocumento | null, valor: string): string | null {
  const normalizado = normalizarDocumento(valor);
  if (normalizado === '') {
    return MENSAJE_OBLIGATORIO;
  }
  if (tipo === null) {
    return null;
  }
  const regla = REGLAS_DOCUMENTO[tipo];
  return regla.patron.test(normalizado) ? null : regla.mensaje;
}

/** Valida el número según el valor de `tipoDocumento` del mismo grupo. */
export const documentoValido: ValidatorFn = (control) => {
  const tipo = (control.parent?.get('tipoDocumento')?.value ?? null) as TipoDocumento | null;
  const mensaje = errorDeDocumento(tipo, textoDe(control.value));
  if (mensaje === null) {
    return null;
  }
  return mensaje === MENSAJE_OBLIGATORIO ? { required: true } : error('documento', mensaje);
};

// --- nombres, lugar, dirección, correo, género ---

const NOMBRE = /^[\p{L}\p{M}' ’-]+$/u;

function limitesDeTexto(minimo: number, maximo: number, mensaje: string): ValidatorFn {
  return (control) => {
    const largo = [...textoDe(control.value).trim()].length;
    return largo >= minimo && largo <= maximo ? null : error('longitud', mensaje);
  };
}

/** Nombres o apellidos: 1 a 60; letras (con tildes y ñ), espacios, apóstrofo y guion. */
export const nombrePersonaValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return null;
  }
  if ([...texto].length > 60) {
    return error('longitud', 'Escribe 60 caracteres como máximo.');
  }
  if (!NOMBRE.test(texto) || !/\p{L}/u.test(texto)) {
    return error('formato', 'Usa solo letras, espacios, apóstrofo o guion.');
  }
  return null;
};

export const lugarNacimientoValido: ValidatorFn = (control) =>
  textoDe(control.value).trim() === ''
    ? null
    : limitesDeTexto(2, 100, 'El lugar debe tener de 2 a 100 caracteres.')(control);

export const direccionValida: ValidatorFn = (control) =>
  textoDe(control.value).trim() === ''
    ? null
    : limitesDeTexto(5, 150, 'La dirección debe tener de 5 a 150 caracteres.')(control);

export const generoOtroValido: ValidatorFn = (control) =>
  textoDe(control.value).trim() === ''
    ? null
    : limitesDeTexto(1, 40, 'Escribe 40 caracteres como máximo.')(control);

const FORMATO_CORREO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export const correoValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return null;
  }
  return texto.length <= 254 && FORMATO_CORREO.test(texto)
    ? null
    : error('correo', 'El correo no tiene un formato válido.');
};

// --- usuario ---

const FORMATO_USUARIO = /^[a-z0-9][a-z0-9._-]{2,28}[a-z0-9]$/;
const RESERVADOS = ['root', 'admin', 'administrador'];

export const usuarioValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim().toLowerCase();
  if (texto === '') {
    return null;
  }
  if (!FORMATO_USUARIO.test(texto)) {
    return error(
      'usuario',
      'Usa de 4 a 30 caracteres: letras, números, punto, guion o guion bajo, y empieza y termina con letra o número.',
    );
  }
  if (RESERVADOS.includes(texto) || texto.startsWith('adm_')) {
    return error('usuario', 'Ese usuario está reservado. Elige otro.');
  }
  return null;
};

// --- RNF-03: contraseña ---

export interface ReglasContrasena {
  longitud: boolean;
  mayuscula: boolean;
  minuscula: boolean;
  numero: boolean;
  especial: boolean;
}

export function reglasDeContrasena(valor: string): ReglasContrasena {
  const largo = [...valor].length;
  return {
    longitud: largo >= 8 && largo <= 64,
    mayuscula: /\p{Lu}/u.test(valor),
    minuscula: /\p{Ll}/u.test(valor),
    numero: /\p{Nd}/u.test(valor),
    especial: /[^\p{L}\p{N}]/u.test(valor),
  };
}

export const MENSAJE_CONTRASENA =
  'La contraseña debe tener de 8 a 64 caracteres, con mayúscula, minúscula, número y un carácter especial.';

export const contrasenaValida: ValidatorFn = (control) => {
  const texto = textoDe(control.value);
  if (texto === '') {
    return null;
  }
  const cumple = Object.values(reglasDeContrasena(texto)).every(Boolean) && !/\p{Cc}/u.test(texto);
  return cumple ? null : error('contrasena', MENSAJE_CONTRASENA);
};

/**
 * Validador de grupo: el control `confirmacion` debe valer igual que `nombreControl`. El error
 * queda en el control de confirmación, para mostrarlo bajo su campo.
 */
export const MENSAJE_NO_COINCIDEN = 'Las contraseñas no coinciden.';

export function coincideCon(nombreControl: string): ValidatorFn {
  return (control: AbstractControl) => {
    const otro = control.parent?.get(nombreControl);
    if (!otro || control.value === '' || control.value === null) {
      return null;
    }
    return control.value === otro.value ? null : error('coincide', MENSAJE_NO_COINCIDEN);
  };
}

// --- fecha de nacimiento (fecha de Colombia) ---

/** La fecha de hoy en Colombia (America/Bogota) como `Date` local a medianoche. */
export function hoyEnColombia(ahora: Date = new Date()): Date {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ahora);
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value);
  return new Date(valor('year'), valor('month') - 1, valor('day'));
}

/** La fecha más antigua permitida: hoy menos 120 años (con 120 años exactos todavía se acepta). */
export function fechaMinimaDeNacimiento(ahora: Date = new Date()): Date {
  const hoy = hoyEnColombia(ahora);
  return new Date(hoy.getFullYear() - 120, hoy.getMonth(), hoy.getDate());
}

export function fechaNacimientoValida(ahora: () => Date = () => new Date()): ValidatorFn {
  return (control: AbstractControl) => {
    const fecha = control.value;
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
      return null;
    }
    const dia = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
    if (dia > hoyEnColombia(ahora())) {
      return error('fechaFutura', MENSAJE_FECHA_FUTURA);
    }
    if (dia < fechaMinimaDeNacimiento(ahora())) {
      return error('fechaAntigua', MENSAJE_FECHA_ANTIGUA);
    }
    return null;
  };
}

export const MENSAJE_MENOR_DE_EDAD =
  'Debes ser mayor de edad (18 años o más) para registrarte como administrador.';

/**
 * Edad mínima del administrador (HU-7.8, R27): 18 años cumplidos hoy en Colombia. Un 29 de febrero
 * sin equivalente se pasa al 28. Solo opina si la fecha ya es válida (ni futura ni de más de 120
 * años): en esos casos se muestra el mensaje de `fechaNacimientoValida`.
 */
export function mayorDeEdad(ahora: () => Date = () => new Date()): ValidatorFn {
  return (control: AbstractControl) => {
    const fecha = control.value;
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
      return null;
    }
    const dia = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
    const hoy = hoyEnColombia(ahora());
    if (dia > hoy || dia < fechaMinimaDeNacimiento(ahora())) {
      return null;
    }
    const anio = hoy.getFullYear() - 18;
    const mes = hoy.getMonth();
    const ultimoDia = new Date(anio, mes + 1, 0).getDate();
    const limite = new Date(anio, mes, Math.min(hoy.getDate(), ultimoDia));
    return dia > limite ? error('menorDeEdad', MENSAJE_MENOR_DE_EDAD) : null;
  };
}

/** `AAAA-MM-DD` con las partes locales de la fecha (la que viaja al backend). */
export function fechaAIso(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

// --- Foto de perfil: tipo y tamaño, solo para la experiencia ---

export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'];
export const TAMANO_MAXIMO_IMAGEN = 2 * 1024 * 1024;

export function errorDeImagen(archivo: { type: string; size: number }): string | null {
  if (!TIPOS_IMAGEN.includes(archivo.type)) {
    return 'La foto debe ser JPG, PNG o WebP.';
  }
  if (archivo.size > TAMANO_MAXIMO_IMAGEN) {
    return 'La foto no puede pesar más de 2 MB.';
  }
  return null;
}
