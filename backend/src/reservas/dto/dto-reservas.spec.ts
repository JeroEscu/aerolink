import { ValidationPipe } from '@nestjs/common';
import { ErrorApi } from '../../common/errores/error-api';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';
import { AgregarCarritoDto } from './agregar-carrito.dto';
import { CambiarItemDto } from './cambiar-item.dto';
import { ConfirmarReservaDto } from './confirmar-reserva.dto';
import { ContinuarCarritoDto } from './continuar-carrito.dto';
import { CotizarReservaDto } from './cotizar-reserva.dto';
import { PagarCarritoDto } from './pagar-carrito.dto';
import { PagarDirectoDto } from './pagar-directo.dto';
import { PagarReservasDto } from './pagar-reservas.dto';
import { ListarReservasDto } from './listar-reservas.dto';
import { ReservarCarritoDto } from './reservar-carrito.dto';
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

describe('AgregarCarritoDto (C1)', () => {
  const valido = {
    pasajeros: 2,
    vuelos: [
      { codigo: 1056, clase: 'ECONOMICA' },
      { codigo: 1055, clase: 'PRIMERA' },
    ],
  };

  it('acepta uno o dos vuelos y 1 a 5 pasajeros', async () => {
    await expect(validar(valido, AgregarCarritoDto)).resolves.toBeDefined();
    await expect(
      validar({ pasajeros: 5, vuelos: [valido.vuelos[0]] }, AgregarCarritoDto),
    ).resolves.toBeDefined();
  });

  it.each([0, 6, '2', 1.5])('rechaza pasajeros %p', async (pasajeros) => {
    const e = await errores({ ...valido, pasajeros }, AgregarCarritoDto);
    expect(e.pasajeros).toBe('Elige de 1 a 5 pasajeros.');
  });

  it.each([
    ['sin vuelos', []],
    ['tres vuelos', [1, 2, 3].map((codigo) => ({ codigo, clase: 'PRIMERA' }))],
    ['repetidos', [1, 1].map((codigo) => ({ codigo, clase: 'PRIMERA' }))],
  ])('rechaza %s', async (_d, vuelos) => {
    const e = await errores({ ...valido, vuelos }, AgregarCarritoDto);
    expect(e.vuelos).toBe('Envía uno o dos vuelos distintos (ida y regreso).');
  });
});

describe('CambiarItemDto (N7)', () => {
  it.each([
    [{ clase: 'PRIMERA' }],
    [{ pasajeros: 3 }],
    [{ clase: 'ECONOMICA', pasajeros: 5 }],
  ])('acepta %j', async (cuerpo) => {
    await expect(validar(cuerpo, CambiarItemDto)).resolves.toBeDefined();
  });

  it('rechaza un cuerpo vacío con un aviso', async () => {
    const e = await errores({}, CambiarItemDto);
    expect(e.clase).toBe('Envía la clase o los pasajeros que quieres cambiar.');
  });

  it.each([0, 6, 2.5, '3'])('rechaza pasajeros %p', async (pasajeros) => {
    const e = await errores({ pasajeros }, CambiarItemDto);
    expect(Object.keys(e)).toEqual(['pasajeros']);
  });

  it('rechaza una clase inválida', async () => {
    const e = await errores({ clase: 'LUJO' }, CambiarItemDto);
    expect(e.clase).toBe('Elige la clase: económica o primera.');
  });

  it('rechaza campos que no existen', async () => {
    const e = await errores({ pasajeros: 2, total: '1' }, CambiarItemDto);
    expect(e.total).toBe('Este campo no está permitido.');
  });
});

describe('ContinuarCarritoDto (C3)', () => {
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  it('acepta de 1 a 10 ids únicos', async () => {
    await expect(
      validar({ items: [id(1)] }, ContinuarCarritoDto),
    ).resolves.toBeDefined();
    await expect(
      validar(
        { items: Array.from({ length: 10 }, (_, i) => id(i + 1)) },
        ContinuarCarritoDto,
      ),
    ).resolves.toBeDefined();
  });

  it.each([
    ['vacía', []],
    ['11 ítems', Array.from({ length: 11 }, (_, i) => id(i + 1))],
    ['repetidos', [id(1), id(1)]],
  ])('rechaza la lista %s', async (_d, items) => {
    const e = await errores({ items }, ContinuarCarritoDto);
    expect(e.items).toBe('Envía de 1 a 10 ítems distintos del carrito.');
  });

  it('rechaza un id que no es UUID', async () => {
    const e = await errores({ items: ['abc'] }, ContinuarCarritoDto);
    expect(e.items).toBe('El identificador del ítem no es válido.');
  });
});

describe('ReservarCarritoDto (N4)', () => {
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const item = (n: number, cambios: object = {}) => ({
    id: id(n),
    precioTiquete: '100000',
    viajeros: [VIAJERO],
    ...cambios,
  });

  it('acepta ítems con precio y viajeros', async () => {
    await expect(
      validar({ items: [item(1), item(2)] }, ReservarCarritoDto),
    ).resolves.toBeDefined();
  });

  it.each([
    ['sin ítems', []],
    ['ids repetidos', [item(1), item(1)]],
    ['11 ítems', Array.from({ length: 11 }, (_, i) => item(i + 1))],
  ])('rechaza %s', async (_d, items) => {
    const e = await errores({ items }, ReservarCarritoDto);
    expect(e.items).toBe('Envía de 1 a 10 ítems distintos del carrito.');
  });

  it('marca el campo del ítem con su posición', async () => {
    const e = await errores(
      {
        items: [
          item(1),
          item(2, {
            precioTiquete: '1.5',
            viajeros: [{ ...VIAJERO, documento: '12' }],
          }),
        ],
      },
      ReservarCarritoDto,
    );
    expect(Object.keys(e).sort()).toEqual([
      'items.1.precioTiquete',
      'items.1.viajeros.0.documento',
    ]);
  });

  it('rechaza un ítem sin viajeros y un id inválido', async () => {
    const e = await errores(
      { items: [item(1, { id: 'x', viajeros: [] })] },
      ReservarCarritoDto,
    );
    expect(e['items.0.id']).toBe('El identificador del ítem no es válido.');
    expect(e['items.0.viajeros']).toBe('Registra de 1 a 5 viajeros.');
  });
});

describe('DTO de pago (T08)', () => {
  const idT = '00000000-0000-4000-8000-0000000000c1';
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const itemP = (n: number, cambios: object = {}) => ({
    id: id(n),
    precioTiquete: '100000',
    viajeros: [VIAJERO],
    ...cambios,
  });

  describe('PagarCarritoDto', () => {
    it('acepta la tarjeta y de 1 a 10 ítems', async () => {
      await expect(
        validar(
          { idTarjeta: idT, items: [itemP(1), itemP(2)] },
          PagarCarritoDto,
        ),
      ).resolves.toBeDefined();
    });

    it.each([
      ['vacía', []],
      ['repetidos', [itemP(1), itemP(1)]],
      ['11 ítems', Array.from({ length: 11 }, (_, i) => itemP(i + 1))],
    ])('rechaza la lista %s', async (_d, items) => {
      const e = await errores({ idTarjeta: idT, items }, PagarCarritoDto);
      expect(e.items).toBe('Envía de 1 a 10 ítems distintos del carrito.');
    });

    it('rechaza una tarjeta que no es UUID y marca el campo del viajero', async () => {
      const e = await errores(
        {
          idTarjeta: 'x',
          items: [itemP(1, { viajeros: [{ ...VIAJERO, documento: '12' }] })],
        },
        PagarCarritoDto,
      );
      expect(e.idTarjeta).toBe('La tarjeta no es válida.');
      expect(Object.keys(e)).toContain('items.0.viajeros.0.documento');
    });
  });

  describe('PagarDirectoDto', () => {
    const valido = {
      idTarjeta: idT,
      vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '100000' }],
      viajeros: [VIAJERO],
    };

    it('acepta uno o dos vuelos con 1 a 5 viajeros', async () => {
      await expect(validar(valido, PagarDirectoDto)).resolves.toBeDefined();
      await expect(
        validar(
          {
            ...valido,
            vuelos: [
              ...valido.vuelos,
              { codigo: 1002, clase: 'PRIMERA', precioTiquete: '200000' },
            ],
          },
          PagarDirectoDto,
        ),
      ).resolves.toBeDefined();
    });

    it.each([
      ['sin vuelos', { vuelos: [] }],
      [
        'vuelos repetidos',
        { vuelos: [valido.vuelos[0], { ...valido.vuelos[0] }] },
      ],
    ])('rechaza %s', async (_d, cambio) => {
      const e = await errores({ ...valido, ...cambio }, PagarDirectoDto);
      expect(e.vuelos).toBe(
        'Envía uno o dos vuelos distintos (ida y regreso).',
      );
    });

    it('rechaza sin viajeros, con 6 viajeros y con precio mal formado', async () => {
      expect(
        (await errores({ ...valido, viajeros: [] }, PagarDirectoDto)).viajeros,
      ).toBe('Registra de 1 a 5 viajeros.');
      expect(
        Object.keys(
          await errores(
            { ...valido, viajeros: Array(6).fill(VIAJERO) },
            PagarDirectoDto,
          ),
        ),
      ).toContain('viajeros');
      expect(
        Object.keys(
          await errores(
            {
              ...valido,
              vuelos: [{ ...valido.vuelos[0], precioTiquete: '1.5' }],
            },
            PagarDirectoDto,
          ),
        ),
      ).toEqual(['vuelos.0.precioTiquete']);
    });
  });

  describe('PagarReservasDto', () => {
    it('acepta de 1 a 10 ids únicos', async () => {
      await expect(
        validar({ idTarjeta: idT, reservas: [id(1), id(2)] }, PagarReservasDto),
      ).resolves.toBeDefined();
    });

    it.each([
      ['vacía', []],
      ['repetidas', [id(1), id(1)]],
      ['11 reservas', Array.from({ length: 11 }, (_, i) => id(i + 1))],
    ])('rechaza la lista %s', async (_d, reservas) => {
      const e = await errores({ idTarjeta: idT, reservas }, PagarReservasDto);
      expect(e.reservas).toBe('Envía de 1 a 10 reservas distintas.');
    });

    it('rechaza ids que no son UUID y campos que no existen', async () => {
      const e = await errores(
        { idTarjeta: idT, reservas: ['abc'], total: '1' },
        PagarReservasDto,
      );
      expect(e.reservas).toBe('El identificador de la reserva no es válido.');
      expect(e.total).toBe('Este campo no está permitido.');
    });
  });
});
