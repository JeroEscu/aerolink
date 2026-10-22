import { FormControl, FormGroup } from '@angular/forms';
import {
  coincideCon,
  contrasenaValida,
  correoValido,
  direccionValida,
  documentoValido,
  errorDeDocumento,
  errorDeImagen,
  fechaAIso,
  fechaMinimaDeNacimiento,
  fechaNacimientoValida,
  generoOtroValido,
  hoyEnColombia,
  lugarNacimientoValido,
  MENSAJE_FECHA_FUTURA,
  MENSAJE_MENOR_DE_EDAD,
  mayorDeEdad,
  mensajeDeErrores,
  nombrePersonaValido,
  normalizarDocumento,
  obligatorioSinEspacios,
  reglasDeContrasena,
  TipoDocumento,
  usuarioValido,
} from './validadores';

const valida = (validador: (c: FormControl) => unknown, valor: unknown) =>
  validador(new FormControl(valor)) === null;

describe('validadores de formulario', () => {
  describe('documento', () => {
    it('normaliza a mayúsculas sin espacios ni guiones', () => {
      expect(normalizarDocumento(' ab-12 3 ')).toBe('AB123');
    });

    it.each([
      ['CEDULA_CIUDADANIA', '123456', true],
      ['CEDULA_CIUDADANIA', '1088123456', true],
      ['CEDULA_CIUDADANIA', '12345', false],
      ['CEDULA_CIUDADANIA', '12345678901', false],
      ['CEDULA_CIUDADANIA', '10881A3456', false],
      ['CEDULA_CIUDADANIA', '1088 123-456', true],
      ['TARJETA_IDENTIDAD', '1234567890', true],
      ['TARJETA_IDENTIDAD', '12345678901', true],
      ['TARJETA_IDENTIDAD', '123456789', false],
      ['TARJETA_IDENTIDAD', '123456789012', false],
      ['PASAPORTE', 'ab1234', true],
      ['PASAPORTE', 'AB123456Z', true],
      ['PASAPORTE', 'AB123', false],
      ['PASAPORTE', 'AB123456ZZ', false],
      ['OTRO', 'x-1234', true],
      ['OTRO', 'X123', false],
      ['OTRO', 'A'.repeat(20), true],
      ['OTRO', 'A'.repeat(21), false],
    ] as [TipoDocumento, string, boolean][])('%s con «%s»: válido=%s', (tipo, valor, esperado) => {
      expect(errorDeDocumento(tipo, valor) === null).toBe(esperado);
    });

    it('el control del número depende del tipo del mismo grupo', () => {
      const grupo = new FormGroup({
        tipoDocumento: new FormControl<TipoDocumento>('CEDULA_CIUDADANIA'),
        dni: new FormControl('AB1234', [documentoValido]),
      });
      grupo.controls.dni.updateValueAndValidity();
      expect(grupo.controls.dni.errors?.['documento']).toBeTruthy();
      grupo.controls.tipoDocumento.setValue('PASAPORTE');
      grupo.controls.dni.updateValueAndValidity();
      expect(grupo.controls.dni.errors).toBeNull();
    });

    it('vacío es obligatorio', () => {
      expect(documentoValido(new FormControl(' '))).toEqual({ required: true });
    });
  });

  describe('textos', () => {
    it.each([
      ['Camila Andrea', true],
      ['José Ángel Peña', true],
      ["O'Brien-Núñez", true],
      ['A', true],
      ['A'.repeat(60), true],
      ['A'.repeat(61), false],
      ['Ana2', false],
      ['Ana_', false],
      ['---', false],
      ['   ', true], // lo cubre `obligatorioSinEspacios`
    ])('nombre «%s»: válido=%s', (valor, esperado) => {
      expect(valida(nombrePersonaValido, valor)).toBe(esperado);
    });

    it('«   » cuenta como vacío', () => {
      expect(obligatorioSinEspacios(new FormControl('   '))).toEqual({ required: true });
      expect(obligatorioSinEspacios(new FormControl(' a '))).toBeNull();
    });

    it.each([
      ['lugar', lugarNacimientoValido, 'P', false],
      ['lugar', lugarNacimientoValido, 'Pereira, Risaralda', true],
      ['lugar', lugarNacimientoValido, 'P'.repeat(101), false],
      ['dirección', direccionValida, 'Cra 1', true],
      ['dirección', direccionValida, 'Cra.', false],
      ['dirección', direccionValida, 'D'.repeat(151), false],
      ['género otro', generoOtroValido, 'G'.repeat(40), true],
      ['género otro', generoOtroValido, 'G'.repeat(41), false],
    ])('%s con %j: válido=%s', (_n, validador, valor, esperado) => {
      expect(valida(validador, valor)).toBe(esperado);
    });

    it.each([
      ['ana@correo.com', true],
      ['ana.p@mail.co.uk', true],
      ['ana@correo', false],
      ['ana correo@a.com', false],
      ['@correo.com', false],
      ['ana@.com', false],
    ])('correo «%s»: válido=%s', (valor, esperado) => {
      expect(valida(correoValido, valor)).toBe(esperado);
    });

    it('el correo no pasa de 254 caracteres', () => {
      expect(valida(correoValido, `${'a'.repeat(250)}@b.co`)).toBe(false);
    });
  });

  describe('usuario', () => {
    it.each([
      ['camila.rojas', true],
      ['CAMILA.ROJAS', true],
      ['abcd', true],
      ['a'.repeat(30), true],
      ['abc', false],
      ['a'.repeat(31), false],
      ['.camila', false],
      ['camila.', false],
      ['camila rojas', false],
      ['camíla', false],
      ['root', false],
      ['Admin', false],
      ['administrador', false],
      ['adm_ana', false],
      ['administrador1', true],
    ])('usuario «%s»: válido=%s', (valor, esperado) => {
      expect(valida(usuarioValido, valor)).toBe(esperado);
    });
  });

  describe('contraseña', () => {
    it('evalúa cada regla', () => {
      expect(reglasDeContrasena('')).toEqual({
        longitud: false,
        mayuscula: false,
        minuscula: false,
        numero: false,
        especial: false,
      });
      expect(reglasDeContrasena('Abc12345!')).toEqual({
        longitud: true,
        mayuscula: true,
        minuscula: true,
        numero: true,
        especial: true,
      });
    });

    it.each([
      ['Abc12345!', true],
      ['Ñandú 123', true], // la Ñ cuenta como mayúscula y el espacio como especial
      ['abc12345!', false],
      ['ABC12345!', false],
      ['Abcdefgh!', false],
      ['Abc123456', false],
      ['Ab1!', false],
      [`Aa1!${'x'.repeat(61)}`, false],
      [`Aa1!${'x'.repeat(60)}`, true],
      ['Abc123\u0007!x', false],
    ])('«%s»: válida=%s', (valor, esperado) => {
      expect(valida(contrasenaValida, valor)).toBe(esperado);
    });
  });

  describe('fecha de nacimiento (fecha de Colombia)', () => {
    // 2026-10-18 12:00 en Bogotá (UTC-5).
    const ahora = () => new Date('2026-10-18T17:00:00Z');
    const validador = fechaNacimientoValida(ahora);
    const error = (fecha: Date | null) => validador(new FormControl(fecha));

    it('hoy en Colombia usa la fecha de Bogotá, no la de UTC', () => {
      // 02:00 UTC del 19 es todavía el 18 en Bogotá.
      expect(fechaAIso(hoyEnColombia(new Date('2026-10-19T02:00:00Z')))).toBe('2026-10-18');
      expect(fechaAIso(hoyEnColombia(new Date('2026-10-19T05:00:00Z')))).toBe('2026-10-19');
    });

    it('acepta hoy, rechaza mañana', () => {
      expect(error(new Date(2026, 9, 18))).toBeNull();
      expect(error(new Date(2026, 9, 19))?.['fechaFutura']).toBeTruthy();
    });

    it('la medianoche UTC todavía es el día anterior en Bogotá', () => {
      const tarde = fechaNacimientoValida(() => new Date('2026-10-19T02:00:00Z'));
      expect(tarde(new FormControl(new Date(2026, 9, 18)))).toBeNull();
      expect(tarde(new FormControl(new Date(2026, 9, 19)))?.['fechaFutura']).toBeTruthy();
    });

    it('acepta 120 años exactos y rechaza un día más', () => {
      expect(error(new Date(1906, 9, 18))).toBeNull();
      expect(error(new Date(1906, 9, 17))?.['fechaAntigua']).toBeTruthy();
      expect(fechaAIso(fechaMinimaDeNacimiento(ahora()))).toBe('1906-10-18');
    });

    it('un menor de 18 años puede registrarse', () => {
      expect(error(new Date(2015, 0, 1))).toBeNull();
    });

    it('sin fecha no opina (lo cubre «obligatorio»)', () => {
      expect(error(null)).toBeNull();
    });

    describe('mayorDeEdad (administrador)', () => {
      const comprobar = (hoyUtc: string, fecha: Date | null) =>
        mayorDeEdad(() => new Date(hoyUtc))(new FormControl(fecha));

      it('acepta 18 años cumplidos hoy y rechaza un día antes', () => {
        expect(comprobar('2026-10-18T17:00:00Z', new Date(2008, 9, 18))).toBeNull();
        expect(comprobar('2026-10-18T17:00:00Z', new Date(2008, 9, 19))?.['menorDeEdad']).toEqual({
          mensaje: MENSAJE_MENOR_DE_EDAD,
        });
        expect(comprobar('2026-10-18T17:00:00Z', new Date(2008, 9, 17))).toBeNull();
      });

      it('el mensaje es el del backend', () => {
        expect(MENSAJE_MENOR_DE_EDAD).toBe(
          'Debes ser mayor de edad (18 años o más) para registrarte como administrador.',
        );
      });

      it('hoy 29 de febrero el límite es el 28 de febrero de hace 18 años', () => {
        // 2028 es bisiesto; 2010 no.
        const hoy = '2028-02-29T17:00:00Z';
        expect(comprobar(hoy, new Date(2010, 1, 28))).toBeNull();
        expect(comprobar(hoy, new Date(2010, 2, 1))?.['menorDeEdad']).toBeTruthy();
      });

      it('usa la fecha de Colombia, no la de UTC', () => {
        // 02:00 UTC del 19 sigue siendo el 18 en Bogotá.
        const hoy = '2026-10-19T02:00:00Z';
        expect(comprobar(hoy, new Date(2008, 9, 18))).toBeNull();
        expect(comprobar(hoy, new Date(2008, 9, 19))?.['menorDeEdad']).toBeTruthy();
      });

      it('no opina si la fecha ya es inválida (futura, de más de 120 años, vacía)', () => {
        const hoy = '2026-10-18T17:00:00Z';
        expect(comprobar(hoy, new Date(2026, 9, 19))).toBeNull();
        expect(comprobar(hoy, new Date(1906, 9, 17))).toBeNull();
        expect(comprobar(hoy, new Date('x'))).toBeNull();
        expect(comprobar(hoy, null)).toBeNull();
      });

      it('con fechaNacimientoValida no hay doble error', () => {
        const control = new FormControl<Date | null>(new Date(2026, 9, 19), [
          fechaNacimientoValida(() => new Date('2026-10-18T17:00:00Z')),
          mayorDeEdad(() => new Date('2026-10-18T17:00:00Z')),
        ]);
        expect(Object.keys(control.errors ?? {})).toEqual(['fechaFutura']);
        expect(mensajeDeErrores(control.errors)).toBe(MENSAJE_FECHA_FUTURA);
      });
    });

    it('fechaAIso usa las partes locales', () => {
      expect(fechaAIso(new Date(1998, 2, 4))).toBe('1998-03-04');
    });
  });

  describe('foto de perfil', () => {
    it.each([
      [{ type: 'image/jpeg', size: 1000 }, null],
      [{ type: 'image/png', size: 2 * 1024 * 1024 }, null],
      [{ type: 'image/webp', size: 1 }, null],
      [{ type: 'image/gif', size: 1000 }, 'La foto debe ser JPG, PNG o WebP.'],
      [{ type: 'application/pdf', size: 1000 }, 'La foto debe ser JPG, PNG o WebP.'],
      [{ type: 'image/png', size: 2 * 1024 * 1024 + 1 }, 'La foto no puede pesar más de 2 MB.'],
    ])('%j', (archivo, esperado) => {
      expect(errorDeImagen(archivo)).toBe(esperado);
    });
  });

  describe('mensajeDeErrores', () => {
    it('sin errores devuelve null', () => {
      expect(mensajeDeErrores(null)).toBeNull();
    });

    it('«required» y los errores propios y del servidor', () => {
      expect(mensajeDeErrores({ required: true })).toBe('Este campo es obligatorio.');
      expect(mensajeDeErrores({ usuario: { mensaje: 'Mensaje propio.' } })).toBe('Mensaje propio.');
      expect(mensajeDeErrores({ servidor: { mensaje: 'Ya existe.' } })).toBe('Ya existe.');
    });

    it('errores del selector de fecha', () => {
      expect(mensajeDeErrores({ matDatepickerParse: { text: 'x' } })).toBe(
        'Escribe la fecha como dd/mm/aaaa.',
      );
      expect(mensajeDeErrores({ matDatepickerMax: {} })).toContain('futura');
    });
  });

  describe('coincideCon', () => {
    const grupo = () =>
      new FormGroup({
        nueva: new FormControl(''),
        repite: new FormControl('', [coincideCon('nueva')]),
      });

    it('no marca error si la confirmación está vacía', () => {
      expect(grupo().controls.repite.errors).toBeNull();
    });

    it('marca «Las contraseñas no coinciden.» si difieren', () => {
      const g = grupo();
      g.controls.nueva.setValue('Abcdef1!');
      g.controls.repite.setValue('Abcdef1?');
      expect(mensajeDeErrores(g.controls.repite.errors)).toBe('Las contraseñas no coinciden.');
    });

    it('no marca error si son iguales', () => {
      const g = grupo();
      g.controls.nueva.setValue('Abcdef1!');
      g.controls.repite.setValue('Abcdef1!');
      expect(g.controls.repite.errors).toBeNull();
    });
  });
});
