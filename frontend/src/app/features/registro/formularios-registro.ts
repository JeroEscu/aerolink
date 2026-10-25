import { FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import {
  agregarLugarNacimiento,
  crearControlesLugar,
} from '../../compartido/selector-lugar-nacimiento/lugar-nacimiento';
import {
  contrasenaValida,
  correoValido,
  direccionValida,
  documentoValido,
  fechaAIso,
  fechaNacimientoValida,
  generoOtroValido,
  Genero,
  nombrePersonaValido,
  normalizarDocumento,
  obligatorioSinEspacios,
  TipoDocumento,
  usuarioValido,
} from '../../core/formularios/validadores';

const texto = (servidor: ErroresServidor, campo: string, validadores: ValidatorFn[] = []) =>
  new FormControl('', {
    nonNullable: true,
    validators: [obligatorioSinEspacios, ...validadores, servidor.validador(campo)],
  });

/** Paso 1: identificación. */
export function crearGrupoIdentificacion(servidor: ErroresServidor) {
  return new FormGroup({
    tipoDocumento: new FormControl<TipoDocumento>('CEDULA_CIUDADANIA', {
      nonNullable: true,
      validators: [servidor.validador('tipoDocumento')],
    }),
    dni: new FormControl('', {
      nonNullable: true,
      validators: [documentoValido, servidor.validador('dni')],
    }),
    nombres: texto(servidor, 'nombres', [nombrePersonaValido]),
    apellidos: texto(servidor, 'apellidos', [nombrePersonaValido]),
  });
}

/** Controles de los datos personales que comparten el cliente y el administrador. */
function controlesDatos(servidor: ErroresServidor) {
  return {
    fechaNacimiento: new FormControl<Date | null>(null, {
      validators: [
        Validators.required,
        fechaNacimientoValida(),
        servidor.validador('fechaNacimiento'),
      ],
    }),
    // País, departamento y municipio (CC1): nunca texto libre.
    ...crearControlesLugar(servidor),
    genero: new FormControl<Genero | ''>('', {
      nonNullable: true,
      validators: [Validators.required, servidor.validador('genero')],
    }),
    // Solo es obligatorio cuando el género es «Otro».
    generoOtro: new FormControl('', {
      nonNullable: true,
      validators: [
        (control) => {
          if (control.parent?.get('genero')?.value !== 'OTRO') {
            return null;
          }
          return obligatorioSinEspacios(control) ?? generoOtroValido(control);
        },
        servidor.validador('generoOtro'),
      ],
    }),
  };
}

/** Datos personales del administrador (CC3): sin dirección de facturación. */
export function crearGrupoDatos(servidor: ErroresServidor) {
  return new FormGroup(controlesDatos(servidor));
}

/** Paso 2 del registro del cliente: los datos personales más la dirección de facturación. */
export function crearGrupoDatosCliente(servidor: ErroresServidor) {
  return new FormGroup({
    ...controlesDatos(servidor),
    direccionFacturacion: texto(servidor, 'direccionFacturacion', [direccionValida]),
  });
}

/** Paso 3: cuenta de acceso. */
export function crearGrupoCuenta(servidor: ErroresServidor) {
  return new FormGroup({
    correo: texto(servidor, 'correo', [correoValido]),
    usuario: texto(servidor, 'usuario', [usuarioValido]),
    contrasena: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, contrasenaValida, servidor.validador('contrasena')],
    }),
  });
}

/** Cuenta de acceso del administrador que completa su registro: sin correo (ya lo tiene). */
export function crearGrupoCuentaSinCorreo(servidor: ErroresServidor) {
  return new FormGroup({
    usuario: texto(servidor, 'usuario', [usuarioValido]),
    contrasena: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, contrasenaValida, servidor.validador('contrasena')],
    }),
  });
}

/** Paso 4: foto, suscripción y autorización de datos. */
export function crearGrupoConfirmar(servidor: ErroresServidor) {
  return new FormGroup({
    imagen: new FormControl<File | null>(null, { validators: [servidor.validador('imagen')] }),
    suscritoNoticias: new FormControl(false, { nonNullable: true }),
    aceptaTratamientoDatos: new FormControl(false, {
      nonNullable: true,
      validators: [Validators.requiredTrue, servidor.validador('aceptaTratamientoDatos')],
    }),
  });
}

export type GrupoIdentificacion = ReturnType<typeof crearGrupoIdentificacion>;
export type GrupoDatos = ReturnType<typeof crearGrupoDatos>;
export type GrupoDatosCliente = ReturnType<typeof crearGrupoDatosCliente>;
export type GrupoCuenta = ReturnType<typeof crearGrupoCuenta>;
export type GrupoCuentaSinCorreo = ReturnType<typeof crearGrupoCuentaSinCorreo>;
export type GrupoConfirmar = ReturnType<typeof crearGrupoConfirmar>;

export interface FormulariosRegistro {
  servidor: ErroresServidor;
  identificacion: GrupoIdentificacion;
  datos: GrupoDatosCliente;
  cuenta: GrupoCuenta;
  confirmar: GrupoConfirmar;
}

export function crearFormulariosRegistro(): FormulariosRegistro {
  const servidor = new ErroresServidor();
  return {
    servidor,
    identificacion: crearGrupoIdentificacion(servidor),
    datos: crearGrupoDatosCliente(servidor),
    cuenta: crearGrupoCuenta(servidor),
    confirmar: crearGrupoConfirmar(servidor),
  };
}

/** Paso (0 a 3) y nombre del control de cada campo que devuelve el servidor. */
export const CAMPO_A_PASO: Record<string, 0 | 1 | 2 | 3> = {
  tipoDocumento: 0,
  dni: 0,
  nombres: 0,
  apellidos: 0,
  fechaNacimiento: 1,
  paisNacimiento: 1,
  departamentoNacimiento: 1,
  municipioNacimiento: 1,
  direccionFacturacion: 1,
  genero: 1,
  generoOtro: 1,
  correo: 2,
  usuario: 2,
  contrasena: 2,
  imagen: 3,
  aceptaTratamientoDatos: 3,
};

/** El control de un campo del servidor (undefined si el campo no existe en el formulario). */
export function controlDeCampo(formularios: FormulariosRegistro, campo: string) {
  const grupos = [
    formularios.identificacion,
    formularios.datos,
    formularios.cuenta,
    formularios.confirmar,
  ] as FormGroup[];
  return grupos[CAMPO_A_PASO[campo] ?? -1]?.get(campo) ?? undefined;
}

/** Arma el cuerpo `multipart/form-data` del registro (contrato del plan, §3). */
export function construirFormData(formularios: FormulariosRegistro): FormData {
  const { identificacion, datos, cuenta, confirmar } = formularios;
  const i = identificacion.getRawValue();
  const d = datos.getRawValue();
  const c = cuenta.getRawValue();
  const k = confirmar.getRawValue();

  const cuerpo = new FormData();
  cuerpo.append('tipoDocumento', i.tipoDocumento);
  cuerpo.append('dni', normalizarDocumento(i.dni));
  cuerpo.append('nombres', i.nombres.trim());
  cuerpo.append('apellidos', i.apellidos.trim());
  cuerpo.append('fechaNacimiento', d.fechaNacimiento ? fechaAIso(d.fechaNacimiento) : '');
  agregarLugarNacimiento(cuerpo, d);
  cuerpo.append('direccionFacturacion', d.direccionFacturacion.trim());
  cuerpo.append('genero', d.genero);
  if (d.genero === 'OTRO') {
    cuerpo.append('generoOtro', d.generoOtro.trim());
  }
  cuerpo.append('correo', c.correo.trim().toLowerCase());
  cuerpo.append('usuario', c.usuario.trim().toLowerCase());
  cuerpo.append('contrasena', c.contrasena);
  cuerpo.append('suscritoNoticias', String(k.suscritoNoticias));
  cuerpo.append('aceptaTratamientoDatos', String(k.aceptaTratamientoDatos));
  if (k.imagen) {
    cuerpo.append('imagen', k.imagen);
  }
  return cuerpo;
}
