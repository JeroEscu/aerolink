import { ValidationPipe } from '@nestjs/common';
import { ErrorApi } from '../../common/errores/error-api';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';
import { ConfirmarReservaDto } from './confirmar-reserva.dto';
import { CotizarReservaDto } from './cotizar-reserva.dto';
import { ListarReservasDto } from './listar-reservas.dto';
import { ValidarViajerosDto } from './validar-viajeros.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: fabricaErroresValidacion,
});

const validar = (cuerpo: object, metatype: new () => object) =>
  pipe.transform(cuerpo, { type: 'body', metatype });

async function errores(
  cuerpo: object,
  metatype: new () => object,
): Promise<Record<string, string>> {
  const error = (await validar(cuerpo, metatype).catch(
    (e: unknown) => e,
  )) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return Object.fromEntries(
    (error.errores ?? []).map((e) => [e.campo, e.mensaje]),
  );
}

const VIAJERO = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: '1234567890',
  nombres: 'Ana María',
  apellidos: 'Pérez',
  fechaNacimiento: '1990-05-20',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'ana@correo.co',
  nombreContacto: 'Luis Pérez',
  telefonoContacto: '+573007654321',
};

describe('CotizarReservaDto', () => {
  const valido = {
    pasajeros: 2,
    vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
  };

  it('acepta uno o dos vuelos y 1 a 5 pasajeros', async () => {
    await expect(validar(valido, CotizarReservaDto)).resolves.toBeDefined();
    await expect(
      validar(
        {
          pasajeros: 5,
          vuelos: [
            { codigo: 1, clase: 'PRIMERA' },
            { codigo: 2, clase: 'ECONOMICA' },
          ],
        },
        CotizarReservaDto,
      ),
    ).resolves.toBeDefined();
  });

  it.each([0, 6, 1.5, '2'])('rechaza pasajeros %p', async (pasajeros) => {
    const e = await errores({ ...valido, pasajeros }, CotizarReservaDto);
    expect(Object.keys(e)).toEqual(['pasajeros']);
  });

  it.each([
    ['sin vuelos', []],
    ['tres vuelos', [1, 2, 3].map((codigo) => ({ codigo, clase: 'PRIMERA' }))],
    [
      'códigos repetidos',
      [1, 1].map((codigo) => ({ codigo, clase: 'PRIMERA' })),
    ],
  ])('rechaza %s', async (_d, vuelos) => {
    const e = await errores({ ...valido, vuelos }, CotizarReservaDto);
    expect(e.vuelos).toBe('Envía uno o dos vuelos distintos (ida y regreso).');
  });

  it('rechaza clase y código inválidos en su campo', async () => {
    const e = await errores(
      { pasajeros: 1, vuelos: [{ codigo: 0, clase: 'LUJO' }] },
      CotizarReservaDto,
    );
    expect(Object.keys(e).sort()).toEqual([
      'vuelos.0.clase',
      'vuelos.0.codigo',
    ]);
  });

  it('rechaza campos que no existen', async () => {
    const e = await errores({ ...valido, total: '1' }, CotizarReservaDto);
    expect(e.total).toBe('Este campo no está permitido.');
  });
});

describe('ValidarViajerosDto y ViajeroDto', () => {
  const valido = { vuelos: [1001], viajeros: [VIAJERO] };

  it('acepta un viajero completo y normaliza documento, correo y textos', async () => {
    const dto = (await validar(
      {
        vuelos: [1001],
        viajeros: [
          {
            ...VIAJERO,
            tipoDocumento: 'PASAPORTE',
            documento: ' ab-123 456 ',
            correo: ' ANA@Correo.co ',
            nombres: '  Ana  ',
          },
        ],
      },
      ValidarViajerosDto,
    )) as ValidarViajerosDto;
    expect(dto.viajeros[0]).toMatchObject({
      documento: 'AB123456',
      correo: 'ana@correo.co',
      nombres: 'Ana',
    });
  });

  it.each([
    [
      'documento',
      { documento: '12' },
      'La cédula debe tener solo números, de 6 a 10 dígitos.',
    ],
    [
      'tipoDocumento',
      { tipoDocumento: 'LICENCIA' },
      'Elige un tipo de documento válido.',
    ],
    ['nombres', { nombres: 'Ana2' }, undefined],
    ['apellidos', { apellidos: '' }, undefined],
    ['fechaNacimiento', { fechaNacimiento: '2999-01-01' }, undefined],
    ['fechaNacimiento', { fechaNacimiento: '1800-01-01' }, undefined],
    ['fechaNacimiento', { fechaNacimiento: '2020-02-31' }, undefined],
    ['genero', { genero: 'X' }, 'Elige un género válido.'],
    [
      'telefono',
      { telefono: '123456' },
      'El teléfono debe tener de 7 a 15 dígitos, con un + opcional al inicio.',
    ],
    ['telefono', { telefono: '+1234567890123456' }, undefined],
    [
      'correo',
      { correo: 'sin-arroba' },
      'El correo no tiene un formato válido.',
    ],
    [
      'nombreContacto',
      { nombreContacto: '   ' },
      'El nombre del contacto debe tener de 1 a 120 caracteres.',
    ],
    ['nombreContacto', { nombreContacto: 'a'.repeat(121) }, undefined],
    ['telefonoContacto', { telefonoContacto: 'abc' }, undefined],
  ])('rechaza %s inválido', async (campo, cambio, mensaje) => {
    const e = await errores(
      { vuelos: [1], viajeros: [{ ...VIAJERO, ...cambio }] },
      ValidarViajerosDto,
    );
    expect(Object.keys(e)).toEqual([`viajeros.0.${campo}`]);
    if (mensaje) {
      expect(e[`viajeros.0.${campo}`]).toBe(mensaje);
    }
  });

  it('rechaza un campo faltante', async () => {
    const { telefono, ...sin } = VIAJERO;
    void telefono;
    const e = await errores(
      { vuelos: [1], viajeros: [sin] },
      ValidarViajerosDto,
    );
    expect(Object.keys(e)).toEqual(['viajeros.0.telefono']);
  });

  it('género Otro exige el texto; sin Otro se ignora', async () => {
    const e = await errores(
      { vuelos: [1], viajeros: [{ ...VIAJERO, genero: 'OTRO' }] },
      ValidarViajerosDto,
    );
    expect(e['viajeros.0.generoOtro']).toBe(
      'Escribe el género, de 1 a 40 caracteres.',
    );
    const largo = await errores(
      {
        vuelos: [1],
        viajeros: [{ ...VIAJERO, genero: 'OTRO', generoOtro: 'x'.repeat(41) }],
      },
      ValidarViajerosDto,
    );
    expect(Object.keys(largo)).toEqual(['viajeros.0.generoOtro']);
    await expect(
      validar(
        {
          vuelos: [1],
          viajeros: [{ ...VIAJERO, genero: 'OTRO', generoOtro: 'Fluido' }],
        },
        ValidarViajerosDto,
      ),
    ).resolves.toBeDefined();
  });

  it('acepta la fecha de hoy', async () => {
    await expect(
      validar(
        {
          vuelos: [1],
          viajeros: [{ ...VIAJERO, fechaNacimiento: hoyEnColombia() }],
        },
        ValidarViajerosDto,
      ),
    ).resolves.toBeDefined();
  });

  it('ubica el error en el viajero correcto', async () => {
    const e = await errores(
      { vuelos: [1], viajeros: [VIAJERO, { ...VIAJERO, correo: 'x' }] },
      ValidarViajerosDto,
    );
    expect(Object.keys(e)).toEqual(['viajeros.1.correo']);
  });

  it.each([
    ['ningún viajero', []],
    ['seis viajeros', Array.from({ length: 6 }, () => VIAJERO)],
  ])('rechaza %s', async (_d, viajeros) => {
    const e = await errores({ ...valido, viajeros }, ValidarViajerosDto);
    expect(e.viajeros).toBe('Registra de 1 a 5 viajeros.');
  });

  it('rechaza vuelos repetidos o con códigos no válidos', async () => {
    for (const vuelos of [[1, 1], ['1'], []]) {
      const e = await errores({ ...valido, vuelos }, ValidarViajerosDto);
      expect(Object.keys(e)).toEqual(['vuelos']);
    }
  });
});

describe('ConfirmarReservaDto', () => {
  const valido = {
    vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '189000' }],
    viajeros: [VIAJERO],
  };

  it('acepta un cuerpo completo', async () => {
    await expect(validar(valido, ConfirmarReservaDto)).resolves.toBeDefined();
  });

  it.each(['', '-1', '1.5', 189000, '1234567890123'])(
    'rechaza el precio %p',
    async (precioTiquete) => {
      const e = await errores(
        { ...valido, vuelos: [{ ...valido.vuelos[0], precioTiquete }] },
        ConfirmarReservaDto,
      );
      expect(Object.keys(e)).toEqual(['vuelos.0.precioTiquete']);
    },
  );

  it('rechaza vuelos repetidos', async () => {
    const e = await errores(
      { ...valido, vuelos: [valido.vuelos[0], valido.vuelos[0]] },
      ConfirmarReservaDto,
    );
    expect(Object.keys(e)).toEqual(['vuelos']);
  });
});

describe('ListarReservasDto', () => {
  it('convierte la página de texto a número y la deja opcional', async () => {
    const dto = (await pipe.transform(
      { pagina: '2' },
      { type: 'query', metatype: ListarReservasDto },
    )) as ListarReservasDto;
    expect(dto.pagina).toBe(2);
    await expect(
      pipe.transform({}, { type: 'query', metatype: ListarReservasDto }),
    ).resolves.toBeDefined();
  });

  it.each(['0', 'x', '-1', '1.5'])('rechaza la página %p', async (pagina) => {
    await expect(
      pipe.transform(
        { pagina },
        { type: 'query', metatype: ListarReservasDto },
      ),
    ).rejects.toBeInstanceOf(ErrorApi);
  });
});
