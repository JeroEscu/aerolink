import { ValidationPipe } from '@nestjs/common';
import { ErrorApi } from '../../common/errores/error-api';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import { CompletarRegistroDto } from './completar-registro.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: fabricaErroresValidacion,
});

const VALIDO = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  dni: '1234567890',
  nombres: 'Ana María',
  apellidos: 'Pérez',
  fechaNacimiento: '1990-05-20',
  lugarNacimiento: 'Medellín',
  direccionFacturacion: 'Calle 1 # 2-3',
  genero: 'FEMENINO',
  usuario: ' Ana.P ',
  contrasena: 'Clave#Segura1',
  aceptaTratamientoDatos: 'true',
};

const validar = (cuerpo: object) =>
  pipe.transform(cuerpo, { type: 'body', metatype: CompletarRegistroDto });

describe('CompletarRegistroDto', () => {
  it('acepta los datos válidos y normaliza usuario y casilla', async () => {
    const dto = (await validar(VALIDO)) as CompletarRegistroDto;
    expect(dto.usuario).toBe('ana.p');
    expect(dto.aceptaTratamientoDatos).toBe(true);
  });

  it.each([
    ['correo', 'x@y.co'],
    ['suscritoNoticias', 'true'],
  ])(
    'rechaza el campo %s (no existe en este formulario)',
    async (campo, valor) => {
      const error = (await validar({ ...VALIDO, [campo]: valor }).catch(
        (e: unknown) => e,
      )) as ErrorApi;
      expect(error).toBeInstanceOf(ErrorApi);
      expect(error.estadoHttp).toBe(400);
      expect(error.errores?.map((e) => e.campo)).toContain(campo);
    },
  );

  it('rechaza un usuario reservado y la casilla sin marcar', async () => {
    const error = (await validar({
      ...VALIDO,
      usuario: 'adm_algo1234',
      aceptaTratamientoDatos: 'false',
    }).catch((e: unknown) => e)) as ErrorApi;
    expect(error.errores?.map((e) => e.campo).sort()).toEqual([
      'aceptaTratamientoDatos',
      'usuario',
    ]);
  });
});
