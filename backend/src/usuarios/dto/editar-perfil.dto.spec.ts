import { ValidationPipe } from '@nestjs/common';
import { ErrorApi } from '../../common/errores/error-api';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import { EditarPerfilDto } from './editar-perfil.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: fabricaErroresValidacion,
});

const VALIDO = {
  nombres: 'Ana María',
  apellidos: 'Pérez',
  direccionFacturacion: 'Calle 1 # 2-3',
  genero: 'FEMENINO',
};

const validar = (cuerpo: object) =>
  pipe.transform(cuerpo, { type: 'body', metatype: EditarPerfilDto });

async function errores(cuerpo: object) {
  const error = (await validar(cuerpo).catch((e: unknown) => e)) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return error.errores ?? [];
}

describe('EditarPerfilDto', () => {
  it('acepta los campos editables', async () => {
    const dto = (await validar(VALIDO)) as EditarPerfilDto;
    expect(dto.nombres).toBe('Ana María');
    expect(dto.correo).toBeUndefined();
  });

  it('la dirección es opcional en el DTO (el servicio la exige al cliente)', async () => {
    const { direccionFacturacion: _omitida, ...sinDireccion } = VALIDO;
    void _omitida;
    await expect(validar(sinDireccion)).resolves.toBeDefined();
  });

  it('una dirección presente debe tener de 5 a 150 caracteres', async () => {
    expect(await errores({ ...VALIDO, direccionFacturacion: 'abc' })).toEqual([
      {
        campo: 'direccionFacturacion',
        mensaje:
          'La dirección de facturación debe tener de 5 a 150 caracteres.',
      },
    ]);
  });

  it.each(['ana@correo.co', 'otro@correo.co', '', 'no-es-correo'])(
    'el correo %p se rechaza con «El correo no se puede modificar.»',
    async (correo) => {
      expect(await errores({ ...VALIDO, correo })).toEqual([
        { campo: 'correo', mensaje: 'El correo no se puede modificar.' },
      ]);
    },
  );

  it.each([
    ['lugarNacimiento', 'Medellín'],
    ['paisNacimiento', 'CO'],
    ['departamentoNacimiento', '66'],
    ['municipioNacimiento', '66682'],
  ])(
    'el campo %s se rechaza con «Este campo no está permitido.»',
    async (campo, valor) => {
      expect(await errores({ ...VALIDO, [campo]: valor })).toEqual([
        { campo, mensaje: 'Este campo no está permitido.' },
      ]);
    },
  );
});
