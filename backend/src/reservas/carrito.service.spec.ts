import { Logger } from '@nestjs/common';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { CarritoService } from './carrito.service';
import { AgregarCarritoDto } from './dto/agregar-carrito.dto';
import { ReservarCarritoDto } from './dto/reservar-carrito.dto';

/**
 * Orden de las sentencias y de las validaciones del carrito sin HTTP ni base de
 * datos (ARQ-2, BD-6). Una base falsa responde por el texto de la consulta y
 * deja la lista de lo que se ejecutó.
 */

const HORA = 3_600_000;
const ID_A = '00000000-0000-4000-8000-00000000000a';
const ID_B = '00000000-0000-4000-8000-00000000000b';

const VIAJERO = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: '1234567890',
  nombres: 'Ana',
  apellidos: 'Pérez',
  fechaNacimiento: '1990-05-20',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'ana@correo.co',
  nombreContacto: 'Luis',
  telefonoContacto: '3007654321',
};

const hora = (ciudad: string) => ({
  instante: '',
  fecha: '',
  hora: '',
  ciudad,
  zona: 'UTC-5',
});

interface Escenario {
  fechaNacimientoCliente?: string;
  /** Códigos de vuelo que ya están en el carrito. */
  enCarrito?: number[];
  salidaVuelo?: Date;
  estadoVuelo?: EstadoVuelo;
  cuposEconomica?: number;
  pagados?: number;
  reservados?: number;
  precioEconomica?: string;
  /** Vuelos que existen en la base falsa. */
  vuelos?: number[];
}

function crear(e: Escenario = {}) {
  const eventos: string[] = [];
  const sentencias: string[] = [];
  const fila = (codigo: number) => ({
    codigo_vuelo: codigo,
    tipo: TipoVuelo.NACIONAL,
    estado: e.estadoVuelo ?? EstadoVuelo.PROGRAMADO,
    salida: e.salidaVuelo ?? new Date(Date.now() + 48 * HORA),
    llegada: new Date(Date.now() + 49 * HORA),
    duracion_minutos: 60,
    origen: 'Pereira',
    zona_origen: 'America/Bogota',
    destino: 'Bogotá',
    zona_destino: 'America/Bogota',
    promocion: null,
    costo_economica: '100000',
    costo_primera: '200000',
    precio_economica: e.precioEconomica ?? '100000',
    precio_primera: '200000',
  });
  const query = jest.fn(
    (sql: string, params: unknown[] = []): Promise<unknown> => {
      sentencias.push(sql);
      if (sql.includes('INSERT INTO carrito')) {
        eventos.push('crear carrito');
        return Promise.resolve([]);
      }
      if (sql.includes('FROM carrito') && sql.includes('FOR UPDATE')) {
        eventos.push('bloquear carrito');
        return Promise.resolve([{ id_carrito: 'k1' }]);
      }
      if (sql.includes('SELECT now()')) {
        return Promise.resolve([{ ahora: new Date() }]);
      }
      if (sql.includes('fecha_nacimiento::text')) {
        return Promise.resolve([
          { fecha_nacimiento: e.fechaNacimientoCliente ?? '1990-05-20' },
        ]);
      }
      if (sql.includes('WHERE id_carrito = $1')) {
        return Promise.resolve(
          (e.enCarrito ?? []).map((c) => ({ codigo_vuelo: c })),
        );
      }
      if (sql.includes('FROM vuelo v')) {
        eventos.push('leer vuelos');
        const codigos = params[0] as number[];
        return Promise.resolve(
          codigos
            .filter((c) => (e.vuelos ?? [1001, 1002]).includes(c))
            .map(fila),
        );
      }
      if (sql.includes('unnest')) {
        return Promise.resolve([]);
      }
      if (sql.includes("r.estado = 'PAGADA'")) {
        eventos.push('contar pagados');
        return Promise.resolve([{ n: e.pagados ?? 0 }]);
      }
      if (sql.includes("r.estado = 'RESERVADA'")) {
        eventos.push('contar reservados');
        return Promise.resolve([{ n: e.reservados ?? 0 }]);
      }
      if (sql.includes('INSERT INTO reserva')) {
        eventos.push('insertar ítem');
        return Promise.resolve([]);
      }
      if (sql.includes('SELECT id_reserva, codigo_vuelo FROM reserva')) {
        return Promise.resolve([
          { id_reserva: ID_A, codigo_vuelo: 1001 },
          { id_reserva: ID_B, codigo_vuelo: 1002 },
        ]);
      }
      if (sql.includes('FOR UPDATE') && sql.includes('FROM reserva')) {
        eventos.push('bloquear reservas');
        return Promise.resolve([
          {
            id_reserva: ID_A,
            codigo_vuelo: 1001,
            clase: 'ECONOMICA',
            pasajeros: 1,
          },
          {
            id_reserva: ID_B,
            codigo_vuelo: 1002,
            clase: 'ECONOMICA',
            pasajeros: 1,
          },
        ]);
      }
      if (sql.includes('nextval')) {
        return Promise.resolve([{ n: '7' }]);
      }
      if (sql.includes("SET estado = 'RESERVADA'")) {
        eventos.push('pasar a reservada');
        return Promise.resolve([[], 1]);
      }
      if (sql.includes('INSERT INTO viajero')) {
        return Promise.resolve([{ id_viajero: 'vj1' }]);
      }
      if (sql.includes('SELECT correo')) {
        return Promise.resolve([{ correo: 'camila@correo.co' }]);
      }
      return Promise.resolve([]);
    },
  );
  const manager = { query };
  const dataSource = {
    manager,
    query,
    transaction: jest.fn(
      async (cb: (m: typeof manager) => Promise<unknown>) => {
        eventos.push('abrir transacción');
        const r = await cb(manager);
        eventos.push('commit');
        return r;
      },
    ),
  };
  const disponibilidad = {
    bloquearVuelos: jest.fn(() => {
      eventos.push('bloquear vuelos');
      return Promise.resolve([]);
    }),
    cuposDisponibles: jest.fn(() =>
      Promise.resolve({ ECONOMICA: e.cuposEconomica ?? 10, PRIMERA: 10 }),
    ),
    cuposDeVuelos: jest.fn(() => Promise.resolve(new Map())),
  };
  const misViajes = {
    detalle: jest.fn((_c: string, id: string) =>
      Promise.resolve({
        id,
        codigo: 'R000007',
        etiqueta: 'RESERVADA',
        vuelo: {
          codigo: 1001,
          tipo: 'NACIONAL',
          origen: 'Pereira',
          destino: 'Bogotá',
          salida: hora('Pereira'),
          llegada: hora('Bogotá'),
          duracionMinutos: 60,
        },
        clase: 'ECONOMICA',
        viajeros: [{ nombres: 'Ana', apellidos: 'Pérez' }],
        precioTiquete: '100000',
        porcentajeDescuento: 0,
        pasajeros: 1,
        total: '100000',
        fechaCreacion: new Date().toISOString(),
        fechaVencimiento: new Date(Date.now() + 24 * HORA).toISOString(),
        fechaCancelacion: null,
        puedeCancelar: true,
      }),
    ),
  };
  const correo = {
    enviar: jest.fn(() => {
      eventos.push('enviar correo');
    }),
  };
  const servicio = new CarritoService(
    dataSource as never,
    disponibilidad as never,
    misViajes as never,
    correo as never,
  );
  return { servicio, eventos, sentencias, dataSource, disponibilidad, correo };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = (await promesa.catch((e: unknown) => e)) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return error.codigo;
}

const agregarDto = (
  vuelos: number[] = [1001],
  pasajeros = 1,
): AgregarCarritoDto =>
  ({
    pasajeros,
    vuelos: vuelos.map((codigo) => ({ codigo, clase: 'ECONOMICA' })),
  }) as AgregarCarritoDto;

describe('CarritoService.agregar (C1, K1)', () => {
  it('crea el carrito, lo bloquea y solo después lee y escribe; no bloquea vuelos', async () => {
    const { servicio, eventos, disponibilidad } = crear();
    await expect(
      servicio.agregar('c1', agregarDto([1001, 1002])),
    ).resolves.toEqual({
      cantidad: 2,
    });
    expect(eventos).toEqual([
      'abrir transacción',
      'crear carrito',
      'bloquear carrito',
      'leer vuelos',
      'contar pagados',
      'contar pagados',
      'insertar ítem',
      'insertar ítem',
      'commit',
    ]);
    expect(disponibilidad.bloquearVuelos).not.toHaveBeenCalled();
  });

  it('suma los ítems que ya había', async () => {
    const { servicio } = crear({ enCarrito: [1500, 1501] });
    expect(await servicio.agregar('c1', agregarDto())).toEqual({ cantidad: 3 });
  });

  it('un cliente menor de edad puede agregar: no consulta su edad', async () => {
    const anio = new Date().getUTCFullYear();
    const { servicio, sentencias } = crear({
      fechaNacimientoCliente: `${anio - 10}-06-01`,
    });
    await expect(servicio.agregar('c1', agregarDto())).resolves.toBeDefined();
    expect(sentencias.some((s) => s.includes('fecha_nacimiento'))).toBe(false);
  });

  it.each([
    [
      'vuelo inexistente',
      { vuelos: [] as number[] },
      [1001],
      'VUELO_NO_DISPONIBLE',
    ],
    [
      'venta cerrada',
      { salidaVuelo: new Date(Date.now() + 30 * 60_000) },
      [1001],
      'VUELO_NO_DISPONIBLE',
    ],
    ['sin cupos', { cuposEconomica: 0 }, [1001], 'CUPO_INSUFICIENTE'],
    ['5 ya comprados', { pagados: 5 }, [1001], 'LIMITE_TIQUETES'],
    [
      'ya en el carrito',
      { enCarrito: [1002] },
      [1001, 1002],
      'VUELO_EN_CARRITO',
    ],
    [
      'carrito lleno',
      { enCarrito: Array.from({ length: 10 }, (_, i) => 2000 + i) },
      [1001],
      'CARRITO_LLENO',
    ],
    [
      '9 ítems y un viaje de dos vuelos',
      { enCarrito: Array.from({ length: 9 }, (_, i) => 2000 + i) },
      [1001, 1002],
      'CARRITO_LLENO',
    ],
  ])('%s: no inserta nada', async (_d, escenario, vuelos, esperado) => {
    const { servicio, eventos } = crear(escenario);
    expect(
      await codigoDeError(servicio.agregar('c1', agregarDto(vuelos))),
    ).toBe(esperado);
    expect(eventos).not.toContain('insertar ítem');
    expect(eventos).not.toContain('commit');
  });

  it('el orden de las validaciones: venta, cupos, límite de comprados, ya en el carrito y, al final, el tope', async () => {
    // Todo falla a la vez: gana la venta cerrada.
    const todo = crear({
      salidaVuelo: new Date(Date.now() + 30 * 60_000),
      cuposEconomica: 0,
      pagados: 5,
      enCarrito: Array.from({ length: 10 }, (_, i) =>
        i === 0 ? 1001 : 2000 + i,
      ),
    });
    expect(await codigoDeError(todo.servicio.agregar('c1', agregarDto()))).toBe(
      'VUELO_NO_DISPONIBLE',
    );
    // Sin la venta cerrada: gana el cupo.
    const cupo = crear({
      cuposEconomica: 0,
      pagados: 5,
      enCarrito: [1001],
    });
    expect(await codigoDeError(cupo.servicio.agregar('c1', agregarDto()))).toBe(
      'CUPO_INSUFICIENTE',
    );
    // Sin cupo: gana el límite de comprados.
    const limite = crear({ pagados: 5, enCarrito: [1001] });
    expect(
      await codigoDeError(limite.servicio.agregar('c1', agregarDto())),
    ).toBe('LIMITE_TIQUETES');
    // Sin límite: gana «ya en el carrito» sobre el tope.
    const repetido = crear({
      enCarrito: Array.from({ length: 10 }, (_, i) =>
        i === 0 ? 1001 : 2000 + i,
      ),
    });
    expect(
      await codigoDeError(repetido.servicio.agregar('c1', agregarDto())),
    ).toBe('VUELO_EN_CARRITO');
  });
});

describe('CarritoService.ver (V11)', () => {
  it('un vuelo cancelado se borra y se devuelve en retirados', async () => {
    const { servicio } = crear({
      estadoVuelo: EstadoVuelo.CANCELADO,
    });
    const q = (
      servicio as unknown as { dataSource: { manager: { query: jest.Mock } } }
    ).dataSource.manager.query;
    // El ítem del carrito del cliente apunta al vuelo 1001.
    const original = q.getMockImplementation() as (
      sql: string,
      params: unknown[],
    ) => Promise<unknown>;
    q.mockImplementation((sql: string, params: unknown[]) => {
      if (
        sql.includes("estado = 'EN_CARRITO'") &&
        sql.includes('ORDER BY fecha_creacion')
      ) {
        return Promise.resolve([
          {
            id_reserva: ID_A,
            codigo_vuelo: 1001,
            clase: 'ECONOMICA',
            pasajeros: 1,
          },
        ]);
      }
      if (sql.startsWith('DELETE FROM reserva')) {
        return Promise.resolve([[{ id_reserva: ID_A }], 1]);
      }
      return original(sql, params);
    });
    const r = await servicio.ver('c1');
    expect(r.items).toEqual([]);
    expect(r.retirados).toEqual([
      {
        codigoVuelo: 1001,
        origen: 'Pereira',
        destino: 'Bogotá',
        motivo: 'CANCELADO',
        mensaje: 'Vuelo 1001 (Pereira → Bogotá): fue cancelado.',
      },
    ]);
    expect(
      q.mock.calls.some(([sql]) =>
        String(sql).startsWith('DELETE FROM reserva'),
      ),
    ).toBe(true);
  });

  it('un ítem que no se pudo borrar (se pagó al mismo tiempo) no se informa como retirado', async () => {
    const { servicio } = crear({ estadoVuelo: EstadoVuelo.CANCELADO });
    const q = (
      servicio as unknown as { dataSource: { manager: { query: jest.Mock } } }
    ).dataSource.manager.query;
    const original = q.getMockImplementation() as (
      sql: string,
      params: unknown[],
    ) => Promise<unknown>;
    q.mockImplementation((sql: string, params: unknown[]) => {
      if (sql.includes('ORDER BY fecha_creacion')) {
        return Promise.resolve([
          {
            id_reserva: ID_A,
            codigo_vuelo: 1001,
            clase: 'ECONOMICA',
            pasajeros: 1,
          },
        ]);
      }
      if (sql.startsWith('DELETE FROM reserva')) {
        return Promise.resolve([[], 0]);
      }
      return original(sql, params);
    });
    expect((await servicio.ver('c1')).retirados).toEqual([]);
  });
});

const itemReservar = (
  id: string,
  viajeros: object[] = [VIAJERO],
  precio = '100000',
) => ({
  id,
  precioTiquete: precio,
  viajeros,
});

const reservarDto = (...items: ReturnType<typeof itemReservar>[]) =>
  ({ items }) as unknown as ReservarCarritoDto;

describe('CarritoService.reservar (N4, BD-6)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('bloquea los vuelos, después las filas del carrito, y envía los correos tras el commit', async () => {
    const { servicio, eventos, correo, disponibilidad } = crear();
    const r = await servicio.reservar(
      'c1',
      reservarDto(itemReservar(ID_A), itemReservar(ID_B)),
    );
    expect(r.reservas).toHaveLength(2);
    expect(eventos).toEqual([
      'abrir transacción',
      'bloquear vuelos',
      'bloquear reservas',
      'leer vuelos',
      'contar reservados',
      'contar reservados',
      'pasar a reservada',
      'pasar a reservada',
      'commit',
      'enviar correo',
      'enviar correo',
    ]);
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledWith(
      expect.anything(),
      [1001, 1002],
    );
    expect(correo.enviar).toHaveBeenCalledWith(
      expect.objectContaining({ para: 'camila@correo.co' }),
    );
  });

  it('el bloqueo de las filas pide el orden por id ascendente', async () => {
    const { servicio, sentencias } = crear();
    await servicio.reservar(
      'c1',
      reservarDto(itemReservar(ID_B), itemReservar(ID_A)),
    );
    const bloqueo = sentencias.find(
      (s) => s.includes('FOR UPDATE') && s.includes('FROM reserva'),
    );
    expect(bloqueo).toContain('ORDER BY id_reserva FOR UPDATE');
  });

  it('un documento repetido o la falta de un adulto se rechazan antes de abrir la transacción', async () => {
    const anio = new Date().getUTCFullYear();
    const a = crear();
    expect(
      await codigoDeError(
        a.servicio.reservar(
          'c1',
          reservarDto(itemReservar(ID_A, [VIAJERO, { ...VIAJERO }])),
        ),
      ),
    ).toBe('VALIDACION');
    const b = crear();
    expect(
      await codigoDeError(
        b.servicio.reservar(
          'c1',
          reservarDto(
            itemReservar(ID_A, [
              { ...VIAJERO, fechaNacimiento: `${anio - 5}-01-01` },
            ]),
          ),
        ),
      ),
    ).toBe('REGLAS_VIAJEROS');
    expect(a.dataSource.transaction).not.toHaveBeenCalled();
    expect(b.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('un cliente menor de edad se rechaza antes de abrir la transacción', async () => {
    const anio = new Date().getUTCFullYear();
    const { servicio, dataSource } = crear({
      fechaNacimientoCliente: `${anio - 10}-06-01`,
    });
    expect(
      await codigoDeError(
        servicio.reservar('c1', reservarDto(itemReservar(ID_A))),
      ),
    ).toBe('MENOR_DE_EDAD');
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it.each([
    [
      'venta cerrada',
      { salidaVuelo: new Date(Date.now() + 30 * 60_000) },
      'VUELO_NO_DISPONIBLE',
    ],
    ['sin cupos', { cuposEconomica: 0 }, 'CUPO_INSUFICIENTE'],
    ['5 reservados', { reservados: 5 }, 'LIMITE_TIQUETES'],
    ['precio cambiado', { precioEconomica: '90000' }, 'PRECIO_CAMBIADO'],
  ])(
    '%s: no pasa nada a RESERVADA y no envía correo',
    async (_d, escenario, esperado) => {
      const { servicio, eventos, correo } = crear(escenario);
      expect(
        await codigoDeError(
          servicio.reservar(
            'c1',
            reservarDto(itemReservar(ID_A), itemReservar(ID_B)),
          ),
        ),
      ).toBe(esperado);
      expect(eventos).not.toContain('pasar a reservada');
      expect(eventos).not.toContain('commit');
      expect(correo.enviar).not.toHaveBeenCalled();
    },
  );

  it('un fallo del correo no deshace la reserva', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { servicio, correo } = crear();
    correo.enviar.mockImplementation(() => {
      throw new Error('sin red');
    });
    await expect(
      servicio.reservar(
        'c1',
        reservarDto(itemReservar(ID_A), itemReservar(ID_B)),
      ),
    ).resolves.toMatchObject({
      reservas: [{ codigo: 'R000007' }, { codigo: 'R000007' }],
    });
  });
});

describe('CarritoService.continuar', () => {
  it('no abre transacción ni bloquea vuelos', async () => {
    const { servicio, dataSource, disponibilidad, sentencias } = crear();
    const q = (
      servicio as unknown as { dataSource: { manager: { query: jest.Mock } } }
    ).dataSource.manager.query;
    const original = q.getMockImplementation() as (
      sql: string,
      params: unknown[],
    ) => Promise<unknown>;
    q.mockImplementation((sql: string, params: unknown[]) => {
      if (sql.includes('WHERE id_reserva = ANY($1) AND id_cliente = $2')) {
        return Promise.resolve([
          { id_reserva: ID_A, codigo_vuelo: 1001, estado: 'EN_CARRITO' },
        ]);
      }
      if (sql.includes('ORDER BY fecha_creacion')) {
        return Promise.resolve([
          {
            id_reserva: ID_A,
            codigo_vuelo: 1001,
            clase: 'ECONOMICA',
            pasajeros: 2,
          },
        ]);
      }
      return original(sql, params);
    });
    const r = await servicio.continuar('c1', { items: [ID_A] });
    expect(r.total).toBe('200000');
    expect(r.vuelos[0]).toMatchObject({ idItem: ID_A, pasajeros: 2 });
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(disponibilidad.bloquearVuelos).not.toHaveBeenCalled();
    expect(sentencias.some((s) => s.includes('FOR UPDATE'))).toBe(false);
  });
});
