import { HttpErrorResponse } from '@angular/common/http';
import {
  codigoDeError,
  erroresDeCampo,
  MENSAJE_GENERICO,
  MENSAJE_SIN_CONEXION,
  mensajeDeError,
} from './error-api';

describe('mensajeDeError', () => {
  it('usa el mensaje del cuerpo de la API', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: { estadoHttp: 400, codigo: 'VALIDACION', mensaje: 'Revisa los datos enviados.' },
    });
    expect(mensajeDeError(err)).toBe('Revisa los datos enviados.');
  });

  it('con estado 0 dice que no hay conexión', () => {
    const err = new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') });
    expect(mensajeDeError(err)).toBe(MENSAJE_SIN_CONEXION);
  });

  it('con un cuerpo sin mensaje o un error ajeno devuelve el mensaje genérico', () => {
    expect(mensajeDeError(new HttpErrorResponse({ status: 500, error: '<html>' }))).toBe(
      MENSAJE_GENERICO,
    );
    expect(mensajeDeError(new Error('x'))).toBe(MENSAJE_GENERICO);
  });
});

describe('erroresDeCampo', () => {
  it('devuelve los errores por campo y vacío si no hay', () => {
    const lista = [{ campo: 'correo', mensaje: 'El correo no tiene un formato válido.' }];
    expect(
      erroresDeCampo(new HttpErrorResponse({ status: 400, error: { errores: lista } })),
    ).toEqual(lista);
    expect(erroresDeCampo(new HttpErrorResponse({ status: 500, error: {} }))).toEqual([]);
  });
});

describe('codigoDeError', () => {
  it('devuelve el código de la API o null', () => {
    expect(
      codigoDeError(new HttpErrorResponse({ status: 400, error: { codigo: 'ARCHIVO_INVALIDO' } })),
    ).toBe('ARCHIVO_INVALIDO');
    expect(codigoDeError(new HttpErrorResponse({ status: 500, error: '<html>' }))).toBeNull();
    expect(codigoDeError(new Error('x'))).toBeNull();
  });
});
