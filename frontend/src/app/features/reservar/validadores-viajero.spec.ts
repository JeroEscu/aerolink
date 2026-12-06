import { FormControl } from '@angular/forms';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { Perfil } from '../../core/modelos/perfil';
import {
  crearGrupoViajero,
  crearViajeros,
  fechaDeIso,
  nombreContactoValido,
  ponerDatosDelPerfil,
  ponerViajero,
  recortarTelefono,
  revalidarDocumentos,
  telefonoValido,
  viajeroDeGrupo,
} from './validadores-viajero';

function llenar(
  grupo: ReturnType<typeof crearGrupoViajero>,
  parcial: Record<string, unknown> = {},
) {
  grupo.patchValue({
    tipoDocumento: 'CEDULA_CIUDADANIA',
    documento: '1088254763',
    nombres: 'Camila',
    apellidos: 'Restrepo Gil',
    fechaNacimiento: new Date(1990, 4, 4),
    genero: 'FEMENINO',
    telefono: '3001234567',
    correo: 'camila@example.test',
    nombreContacto: 'Julián Restrepo',
    telefonoContacto: '+573109876543',
    ...parcial,
  });
}

describe('validadores del viajero (R2)', () => {
  describe('telefonoValido', () => {
    it.each(['3001234567', '+573001234567', '1234567', '123456789012345'])('acepta %s', (t) => {
      expect(telefonoValido(new FormControl(t))).toBeNull();
    });

    it.each([
      '123456',
      '1234567890123456',
      '300 123 4567',
      '300-123-4567',
      'abc1234567',
      '++57300123',
    ])('rechaza %s con su mensaje', (t) => {
      const error = telefonoValido(new FormControl(t));
      expect(error?.['telefono'].mensaje).toContain('7 a 15 dígitos');
    });

    it('el vacío lo resuelve «obligatorio», no este validador', () => {
      expect(telefonoValido(new FormControl(''))).toBeNull();
    });
  });

  describe('recortarTelefono', () => {
    it.each([
      ['12345678901234567', '123456789012345'],
      ['+12345678901234567', '+123456789012345'],
      ['123456789012345', '123456789012345'],
      ['+123456789012345', '+123456789012345'],
      ['3001234567', '3001234567'],
      ['abc1234567890123456789', 'abc123456789012345'],
      ['300 123 4567 8901 2345 6', '300 123 4567 8901 2 '],
      ['', ''],
    ])('%s pasa a %s', (entrada, esperado) => {
      expect(recortarTelefono(entrada)).toBe(esperado);
    });
  });

  it('nombreContactoValido acepta hasta 120 caracteres', () => {
    expect(nombreContactoValido(new FormControl('a'.repeat(120)))).toBeNull();
    expect(nombreContactoValido(new FormControl('a'.repeat(121)))).not.toBeNull();
  });

  describe('grupo de un viajero', () => {
    it('vacío es inválido y con todo correcto es válido', () => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      expect(grupo.valid).toBe(false);
      llenar(grupo);
      expect(grupo.valid).toBe(true);
    });

    it('el documento se valida según su tipo (pasaporte con guion no cuenta como cédula)', () => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      llenar(grupo, { documento: 'PE-084512', tipoDocumento: 'PASAPORTE' });
      expect(grupo.controls.documento.valid).toBe(true);
      grupo.controls.tipoDocumento.setValue('CEDULA_CIUDADANIA');
      grupo.controls.documento.updateValueAndValidity();
      expect(grupo.controls.documento.errors?.['documento']).toBeTruthy();
    });

    it('sin tipo elegido, el documento solo exige que no esté vacío (no falla)', () => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      grupo.controls.documento.setValue('123');
      expect(grupo.controls.documento.errors).toBeNull();
      grupo.controls.documento.setValue('');
      expect(grupo.controls.documento.errors?.['required']).toBe(true);
    });

    it('género Otro exige el texto; con otro género no', () => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      llenar(grupo, { genero: 'OTRO', generoOtro: '' });
      grupo.controls.generoOtro.updateValueAndValidity();
      expect(grupo.controls.generoOtro.errors?.['required']).toBe(true);
      grupo.controls.generoOtro.setValue('Agénero');
      expect(grupo.controls.generoOtro.valid).toBe(true);
      grupo.controls.genero.setValue('FEMENINO');
      grupo.controls.generoOtro.setValue('');
      expect(grupo.controls.generoOtro.valid).toBe(true);
    });

    it.each([
      ['nombres con números', { nombres: 'Cam1la' }, 'nombres'],
      ['correo inválido', { correo: 'camila@' }, 'correo'],
      ['teléfono corto', { telefono: '123' }, 'telefono'],
      ['teléfono del contacto con letras', { telefonoContacto: 'abc' }, 'telefonoContacto'],
      ['fecha futura', { fechaNacimiento: new Date(2999, 0, 1) }, 'fechaNacimiento'],
      [
        'fecha de hace más de 120 años',
        { fechaNacimiento: new Date(1800, 0, 1) },
        'fechaNacimiento',
      ],
      ['género sin elegir', { genero: '' }, 'genero'],
      ['apellidos vacíos', { apellidos: '   ' }, 'apellidos'],
    ])('rechaza %s', (_d, parcial, campo) => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      llenar(grupo, parcial);
      expect(grupo.get(campo)?.invalid).toBe(true);
    });
  });

  describe('documento repetido entre viajeros (X13)', () => {
    it('marca al segundo viajero con el mismo tipo y número (normalizado)', () => {
      const lista = crearViajeros(new ErroresServidor(), 2);
      llenar(lista.at(0));
      llenar(lista.at(1), { documento: ' 1088-254763 ' });
      revalidarDocumentos(lista);
      expect(lista.at(0).controls.documento.errors).toBeNull();
      expect(lista.at(1).controls.documento.errors?.['repetido'].mensaje).toContain(
        'ya está en otro viajero',
      );
    });

    it('el mismo número con otro tipo no es repetido', () => {
      const lista = crearViajeros(new ErroresServidor(), 2);
      llenar(lista.at(0), { tipoDocumento: 'OTRO', documento: 'AB12345' });
      llenar(lista.at(1), { tipoDocumento: 'PASAPORTE', documento: 'AB12345' });
      revalidarDocumentos(lista);
      expect(lista.at(1).controls.documento.errors).toBeNull();
    });

    it('correo, teléfono y contacto repetidos se aceptan', () => {
      const lista = crearViajeros(new ErroresServidor(), 2);
      llenar(lista.at(0));
      llenar(lista.at(1), { documento: '1088254764' });
      revalidarDocumentos(lista);
      expect(lista.valid).toBe(true);
    });

    it('al corregir el primero, el repetido del segundo desaparece al revalidar', () => {
      const lista = crearViajeros(new ErroresServidor(), 2);
      llenar(lista.at(0));
      llenar(lista.at(1));
      revalidarDocumentos(lista);
      expect(lista.at(1).controls.documento.invalid).toBe(true);
      lista.at(0).controls.documento.setValue('1088254770');
      revalidarDocumentos(lista);
      expect(lista.at(1).controls.documento.valid).toBe(true);
    });
  });

  describe('errores del servidor', () => {
    it('se ubican por `viajeros.N.campo` y desaparecen al corregir el valor', () => {
      const servidor = new ErroresServidor();
      const lista = crearViajeros(servidor, 2);
      llenar(lista.at(0));
      llenar(lista.at(1), { documento: '1088254764' });
      const control = lista.at(1).controls.documento;
      servidor.poner(
        'viajeros.1.documento',
        control,
        'Este documento ya tiene un tiquete en este vuelo',
      );
      expect(control.errors?.['servidor'].mensaje).toContain('ya tiene un tiquete');
      expect(lista.at(0).controls.documento.valid).toBe(true);
      control.setValue('1088254765');
      expect(control.valid).toBe(true);
    });
  });

  describe('conversión', () => {
    it('viajeroDeGrupo normaliza el documento, recorta y da la fecha en AAAA-MM-DD', () => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      llenar(grupo, {
        tipoDocumento: 'PASAPORTE',
        documento: ' pe-084512 ',
        nombres: ' Camila ',
        fechaNacimiento: new Date(1990, 0, 5),
      });
      const v = viajeroDeGrupo(grupo);
      expect(v.documento).toBe('PE084512');
      expect(v.nombres).toBe('Camila');
      expect(v.fechaNacimiento).toBe('1990-01-05');
      expect(v.generoOtro).toBeUndefined();
    });

    it('con género Otro envía el texto', () => {
      const grupo = crearGrupoViajero(new ErroresServidor(), 0);
      llenar(grupo, { genero: 'OTRO', generoOtro: ' Agénero ' });
      expect(viajeroDeGrupo(grupo).generoOtro).toBe('Agénero');
    });

    it('ponerViajero deja el grupo igual al viajero guardado', () => {
      const origen = crearGrupoViajero(new ErroresServidor(), 0);
      llenar(origen, { genero: 'OTRO', generoOtro: 'Agénero' });
      const guardado = viajeroDeGrupo(origen);
      const destino = crearGrupoViajero(new ErroresServidor(), 0);
      ponerViajero(destino, guardado);
      expect(viajeroDeGrupo(destino)).toEqual(guardado);
    });

    it('fechaDeIso lee AAAA-MM-DD como fecha local', () => {
      const f = fechaDeIso('1990-05-04')!;
      expect([f.getFullYear(), f.getMonth(), f.getDate()]).toEqual([1990, 4, 4]);
      expect(fechaDeIso('04/05/1990')).toBeNull();
    });
  });

  it('«Usar mis datos» llena lo del perfil y deja teléfono y contacto vacíos (B3)', () => {
    const grupo = crearGrupoViajero(new ErroresServidor(), 0);
    const perfil = {
      tipoDocumento: 'CEDULA_CIUDADANIA',
      dni: '1088254763',
      nombres: 'Camila',
      apellidos: 'Restrepo Gil',
      fechaNacimiento: '1990-05-04',
      genero: 'FEMENINO',
      generoOtro: null,
      correo: 'camila@example.test',
    } as Perfil;
    ponerDatosDelPerfil(grupo, perfil);
    const v = grupo.getRawValue();
    expect(v.tipoDocumento).toBe('CEDULA_CIUDADANIA');
    expect(v.documento).toBe('1088254763');
    expect(v.nombres).toBe('Camila');
    expect(v.apellidos).toBe('Restrepo Gil');
    expect(v.correo).toBe('camila@example.test');
    expect(v.genero).toBe('FEMENINO');
    expect((v.fechaNacimiento as Date).getFullYear()).toBe(1990);
    expect(v.telefono).toBe('');
    expect(v.nombreContacto).toBe('');
    expect(v.telefonoContacto).toBe('');
  });
});
