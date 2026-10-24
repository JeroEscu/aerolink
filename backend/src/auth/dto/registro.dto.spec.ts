import { ValidationPipe } from '@nestjs/common';
import { ErrorApi } from '../../common/errores/error-api';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import { RegistroDto } from './registro.dto';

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
  paisNacimiento: 'CO',
  departamentoNacimiento: '66',
  municipioNacimiento: '66682',
  direccionFacturacion: 'Calle 1 # 2-3',
  genero: 'FEMENINO',
  correo: 'ana@correo.co',
  usuario: 'ana.p',
  contrasena: 'Clave#Segura1',
  aceptaTratamientoDatos: 'true',
};

const validar = (cuerpo: object) =>
  pipe.transform(cuerpo, { type: 'body', metatype: RegistroDto });

async function camposConError(cuerpo: object): Promise<string[]> {
  const error = (await validar(cuerpo).catch((e: unknown) => e)) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return (error.errores ?? []).map((e) => e.campo);
}

describe('RegistroDto: lugar de nacimiento y dirección', () => {
  it('acepta Colombia con los tres códigos y la dirección', async () => {
    const dto = (await validar(VALIDO)) as RegistroDto;
    expect(dto.paisNacimiento).toBe('CO');
    expect(dto.departamentoNacimiento).toBe('66');
    expect(dto.municipioNacimiento).toBe('66682');
    expect(dto.direccionFacturacion).toBe('Calle 1 # 2-3');
  });

  it('pasa el país a mayúsculas y recorta espacios', async () => {
    const dto = (await validar({
      ...VALIDO,
      paisNacimiento: ' es ',
      departamentoNacimiento: '',
      municipioNacimiento: '  ',
    })) as RegistroDto;
    expect(dto.paisNacimiento).toBe('ES');
  });

  it('un texto vacío en departamento y municipio cuenta como ausente', async () => {
    const dto = (await validar({
      ...VALIDO,
      paisNacimiento: 'ES',
      departamentoNacimiento: '',
      municipioNacimiento: '  ',
    })) as RegistroDto;
    expect(dto.departamentoNacimiento).toBeUndefined();
    expect(dto.municipioNacimiento).toBeUndefined();
  });

  it.each([
    ['paisNacimiento', ''],
    ['paisNacimiento', 'COL'],
    ['paisNacimiento', '1A'],
    ['departamentoNacimiento', '6'],
    ['departamentoNacimiento', 'AB'],
    ['municipioNacimiento', '66'],
    ['municipioNacimiento', '6668A'],
  ])('rechaza %s con %p', async (campo, valor) => {
    expect(await camposConError({ ...VALIDO, [campo]: valor })).toEqual([
      campo,
    ]);
  });

  it('rechaza el campo antiguo lugarNacimiento', async () => {
    expect(
      await camposConError({ ...VALIDO, lugarNacimiento: 'Medellín' }),
    ).toEqual(['lugarNacimiento']);
  });

  it('la dirección es obligatoria y de 5 a 150 caracteres', async () => {
    const { direccionFacturacion: _omitida, ...sinDireccion } = VALIDO;
    void _omitida;
    expect(await camposConError(sinDireccion)).toEqual([
      'direccionFacturacion',
    ]);
    expect(
      await camposConError({ ...VALIDO, direccionFacturacion: 'abc' }),
    ).toEqual(['direccionFacturacion']);
  });
});
