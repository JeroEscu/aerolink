import {
  ArgumentsHost,
  ForbiddenException,
  PayloadTooLargeException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import { CuerpoError, ErrorApi } from './error-api';
import { FiltroErrores } from './filtro-errores';

function preparar() {
  const reply = jest.fn();
  const adaptador = {
    reply,
    getRequestUrl: jest.fn().mockReturnValue('/api/algo?token=abc'),
  };
  const filtro = new FiltroErrores({
    httpAdapter: adaptador,
  } as unknown as HttpAdapterHost);
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({}),
      getResponse: () => ({}),
    }),
  } as unknown as ArgumentsHost;
  const ejecutar = (excepcion: unknown) => {
    filtro.catch(excepcion, host);
    const [, cuerpo, estado] = reply.mock.calls[0] as [
      unknown,
      CuerpoError,
      number,
    ];
    return { cuerpo, estado };
  };
  return { ejecutar };
}

describe('FiltroErrores', () => {
  it('401 se traduce a NO_AUTENTICADO', () => {
    const { cuerpo, estado } = preparar().ejecutar(new UnauthorizedException());
    expect(estado).toBe(401);
    expect(cuerpo).toMatchObject({ estadoHttp: 401, codigo: 'NO_AUTENTICADO' });
  });

  it('403 se traduce a PROHIBIDO', () => {
    const { cuerpo, estado } = preparar().ejecutar(new ForbiddenException());
    expect(estado).toBe(403);
    expect(cuerpo).toMatchObject({ estadoHttp: 403, codigo: 'PROHIBIDO' });
  });

  it('429 se traduce a DEMASIADAS_SOLICITUDES', () => {
    const { cuerpo, estado } = preparar().ejecutar(new ThrottlerException());
    expect(estado).toBe(429);
    expect(cuerpo).toMatchObject({
      estadoHttp: 429,
      codigo: 'DEMASIADAS_SOLICITUDES',
      mensaje: 'Demasiadas solicitudes. Intenta de nuevo en un momento.',
    });
  });

  it('413 se traduce a CARGA_DEMASIADO_GRANDE en español', () => {
    const { cuerpo, estado } = preparar().ejecutar(
      new PayloadTooLargeException('File too large'),
    );
    expect(estado).toBe(413);
    expect(cuerpo).toMatchObject({
      estadoHttp: 413,
      codigo: 'CARGA_DEMASIADO_GRANDE',
      mensaje: 'El archivo o los datos enviados superan el tamaño permitido.',
    });
    expect(JSON.stringify(cuerpo)).not.toContain('File too large');
  });

  it('un 413 que no es HttpException (body-parser) también se traduce', () => {
    const { cuerpo, estado } = preparar().ejecutar({ statusCode: 413 });
    expect(estado).toBe(413);
    expect(cuerpo.codigo).toBe('CARGA_DEMASIADO_GRANDE');
  });

  it('un ErrorApi conserva su código, mensaje y errores', () => {
    const { cuerpo, estado } = preparar().ejecutar(
      new ErrorApi(409, 'CONFLICTO', 'Ese usuario ya existe.', [
        { campo: 'usuario', mensaje: 'Ya está en uso.' },
      ]),
    );
    expect(estado).toBe(409);
    expect(cuerpo).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Ese usuario ya existe.',
      errores: [{ campo: 'usuario', mensaje: 'Ya está en uso.' }],
    });
  });

  it('la ruta no incluye la cadena de consulta y la fecha es ISO', () => {
    const { cuerpo } = preparar().ejecutar(new ForbiddenException());
    expect(cuerpo.ruta).toBe('/api/algo');
    expect(new Date(cuerpo.fecha).toISOString()).toBe(cuerpo.fecha);
  });

  it('un error cualquiera es 500 ERROR_INTERNO sin detalles', () => {
    const espia = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { cuerpo, estado } = preparar().ejecutar(new Error('clave-secreta'));
    expect(estado).toBe(500);
    expect(cuerpo.codigo).toBe('ERROR_INTERNO');
    expect(JSON.stringify(cuerpo)).not.toContain('clave-secreta');
    expect(cuerpo.errores).toBeUndefined();
    espia.mockRestore();
  });
});
