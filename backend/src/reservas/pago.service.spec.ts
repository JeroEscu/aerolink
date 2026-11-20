import { Logger } from '@nestjs/common';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { PagarCarritoDto } from './dto/pagar-carrito.dto';
import { PagarDirectoDto } from './dto/pagar-directo.dto';
import { PagarReservasDto } from './dto/pagar-reservas.dto';
import {
  PagoService,
  mensajeReservaNoPagable,
  mensajeSaldoInsuficiente,
  mensajeTarjetaVencida,
} from './pago.service';

/**
 * Orden de las sentencias de bloqueo y reglas del pago sin HTTP ni base de
 * datos (ARQ-2, BD-6): vuelos → filas `reserva` → tarjeta, todo antes de
 * escribir, y los correos solo después del commit. Una base falsa responde por
 * el texto de la consulta y deja la lista de lo que se ejecutó.
 */

const HORA = 3_600_000;
const ID_A = '00000000-0000-4000-8000-00000000000a';
const ID_B = '00000000-0000-4000-8000-00000000000b';
const TARJETA = '00000000-0000-4000-8000-0000000000c1';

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
  saldo?: string;
  tarjetaVencida?: boolean;
  tarjetaPropia?: boolean;
  fechaNacimientoCliente?: string;
  salidaVuelo?: Date;
  cuposEconomica?: number;
  pagados?: number;
  precioEconomica?: string;
  estadoReserva?: string;
  reservaVencida?: boolean;
}

function crear(e: Escenario = {}) {
  const eventos: string[] = [];
  const fila = (codigo: number) => ({
    codigo_vuelo: codigo,
    tipo: TipoVuelo.NACIONAL,
    estado: EstadoVuelo.PROGRAMADO,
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
    (sqlOriginal: string, params: unknown[] = []): Promise<unknown> => {
      const sql = sqlOriginal.replace(/\s+/g, ' ');
      if (sql.includes('SELECT now()')) {
        return Promise.resolve([{ ahora: new Date() }]);
      }
      if (sql.includes('fecha_nacimiento::text')) {
        return Promise.resolve([
          { fecha_nacimiento: e.fechaNacimientoCliente ?? '1990-05-20' },
        ]);
      }
      if (
        sql.includes(
          'FROM tarjeta_simulada WHERE id_tarjeta = $1 AND id_cliente',
        )
      ) {
        return Promise.resolve(
          e.tarjetaPropia === false ? [] : [{ '?column?': 1 }],
        );
      }
      if (sql.includes('FROM tarjeta_simulada') && sql.includes('FOR UPDATE')) {
        eventos.push('bloquear tarjeta');
        return Promise.resolve([
          { id_tarjeta: TARJETA, saldo: e.saldo ?? '1000000' },
        ]);
      }
      if (sql.includes('fecha_vencimiento < $2::date')) {
        return Promise.resolve([
          {
            tipo: 'CREDITO',
            numero: '4000000000001234',
            vencida: e.tarjetaVencida ?? false,
          },
        ]);
      }
      if (sql.includes('FROM vuelo v')) {
        eventos.push('leer vuelos');
        return Promise.resolve((params[0] as number[]).map(fila));
      }
      if (sql.includes('unnest')) {
        return Promise.resolve([]);
      }
      if (sql.includes("r.estado = 'PAGADA'")) {
        eventos.push('contar pagados');
        return Promise.resolve(
          e.pagados ? [{ codigo_vuelo: 1001, n: e.pagados }] : [],
        );
      }
      if (
        sql.includes(
          'FROM reserva WHERE id_reserva = ANY($1) AND id_cliente',
        ) &&
        !sql.includes('FOR UPDATE')
      ) {
        return Promise.resolve([
          { codigo_vuelo: 1001 },
          { codigo_vuelo: 1002 },
        ]);
      }
      if (sql.includes('FOR UPDATE') && sql.includes('FROM reserva')) {
        eventos.push('bloquear reservas');
        return Promise.resolve([
          {
            id_reserva: ID_A,
            codigo_reserva: 'R000001',
            codigo_vuelo: 1001,
            estado: e.estadoReserva ?? 'RESERVADA',
            clase: 'ECONOMICA',
            pasajeros: 1,
            fecha_vencimiento: new Date(Date.now() - HORA),
            vencida: e.reservaVencida ?? false,
          },
          {
            id_reserva: ID_B,
            codigo_reserva: 'R000002',
            codigo_vuelo: 1002,
            estado: e.estadoReserva ?? 'RESERVADA',
            clase: 'ECONOMICA',
            pasajeros: 1,
            fecha_vencimiento: new Date(Date.now() + HORA),
            vencida: false,
          },
        ]);
      }
      if (sql.includes('FROM tiquete WHERE id_reserva = ANY')) {
        return Promise.resolve([
          { id_reserva: ID_A, total: '100000', n: 1 },
          { id_reserva: ID_B, total: '100000', n: 1 },
        ]);
      }
      if (sql.includes('nextval')) {
        return Promise.resolve([{ n: '7' }]);
      }
      if (sql.includes('INSERT INTO reserva')) {
        eventos.push('escribir');
        return Promise.resolve([{ id_reserva: ID_A }]);
      }
      if (sql.includes('UPDATE reserva')) {
        eventos.push('escribir');
        return Promise.resolve([[], 1]);
      }
      if (sql.includes('INSERT INTO viajero')) {
        return Promise.resolve([{ id_viajero: 'vj1' }]);
      }
      if (sql.includes('INSERT INTO movimiento_financiero')) {
        eventos.push('insertar pago');
        return Promise.resolve([]);
      }
      if (sql.includes('UPDATE tarjeta_simulada')) {
        eventos.push('actualizar saldo');
        return Promise.resolve([[], 1]);
      }
      if (sql.includes('SELECT vj.correo')) {
        return Promise.resolve([{ correo: 'ana@correo.co' }]);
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
  };
  const misViajes = {
    detalle: jest.fn((_c: string, id: string) =>
      Promise.resolve({
        id,
        codigo: 'R000007',
        etiqueta: 'PAGADA',
        vuelo: {
          codigo: 1001,
          origen: 'Pereira',
          destino: 'Bogotá',
          salida: hora('Pereira'),
          llegada: hora('Bogotá'),
        },
        clase: 'ECONOMICA',
        viajeros: [{ nombres: 'Ana', apellidos: 'Pérez' }],
        total: '100000',
      }),
    ),
  };
  const correo = {
    enviar: jest.fn(() => {
      eventos.push('enviar correo');
    }),
  };
  const servicio = new PagoService(
    dataSource as never,
    disponibilidad as never,
    misViajes as never,
    correo as never,
  );
  return { servicio, eventos, dataSource, disponibilidad, correo, query };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = (await promesa.catch((x: unknown) => x)) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return error.codigo;
}

const directo = (): PagarDirectoDto =>
  ({
    idTarjeta: TARJETA,
    vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '100000' }],
    viajeros: [VIAJERO],
  }) as unknown as PagarDirectoDto;

const carrito = (): PagarCarritoDto =>
  ({
    idTarjeta: TARJETA,
    items: [
      { id: ID_B, precioTiquete: '100000', viajeros: [VIAJERO] },
      { id: ID_A, precioTiquete: '100000', viajeros: [{ ...VIAJERO }] },
    ],
  }) as unknown as PagarCarritoDto;

const reservas = (): PagarReservasDto => ({
  idTarjeta: TARJETA,
  reservas: [ID_A, ID_B],
});

describe('PagoService: orden de bloqueo y correos (BD-6, X16)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('directo: vuelos, tarjeta y solo después escribe; correos tras el commit', async () => {
    const { servicio, eventos } = crear();
    await servicio.pagarDirecto('c1', directo());
    expect(eventos).toEqual([
      'abrir transacción',
      'bloquear vuelos',
      'leer vuelos',
      'contar pagados',
      'bloquear tarjeta',
      'escribir',
      'insertar pago',
      'actualizar saldo',
      'commit',
      'enviar correo',
      'enviar correo',
    ]);
  });

  it('carrito: vuelos, filas reserva por id y tarjeta, en ese orden', async () => {
    const { servicio, eventos, disponibilidad, query } = crear({
      estadoReserva: 'EN_CARRITO',
    });
    await servicio.pagarCarrito('c1', carrito());
    const orden = eventos.filter((x) => x.startsWith('bloquear'));
    expect(orden).toEqual([
      'bloquear vuelos',
      'bloquear reservas',
      'bloquear tarjeta',
    ]);
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledWith(
      expect.anything(),
      [1001, 1002],
    );
    const bloqueo = query.mock.calls
      .map(([sql]) => String(sql))
      .find((s) => s.includes('FROM reserva') && s.includes('FOR UPDATE'));
    expect(bloqueo).toContain('ORDER BY id_reserva FOR UPDATE');
    expect(eventos.indexOf('bloquear tarjeta')).toBeLessThan(
      eventos.indexOf('escribir'),
    );
  });

  it('reservas: vuelos, filas reserva y tarjeta antes de escribir', async () => {
    const { servicio, eventos } = crear();
    await servicio.pagarReservas('c1', reservas());
    expect(eventos.filter((x) => x.startsWith('bloquear'))).toEqual([
      'bloquear vuelos',
      'bloquear reservas',
      'bloquear tarjeta',
    ]);
    expect(eventos.indexOf('bloquear tarjeta')).toBeLessThan(
      eventos.indexOf('escribir'),
    );
    expect(eventos.filter((x) => x === 'insertar pago')).toHaveLength(2);
  });

  it('el menor, el documento repetido, el sin adulto y la tarjeta ajena se rechazan antes de la transacción', async () => {
    const anio = new Date().getUTCFullYear();
    const menor = crear({ fechaNacimientoCliente: `${anio - 10}-06-01` });
    expect(
      await codigoDeError(menor.servicio.pagarDirecto('c1', directo())),
    ).toBe('MENOR_DE_EDAD');
    const repetido = crear();
    const dto = { ...directo(), viajeros: [VIAJERO, { ...VIAJERO }] };
    expect(
      await codigoDeError(repetido.servicio.pagarDirecto('c1', dto as never)),
    ).toBe('VALIDACION');
    const sinAdulto = crear();
    const dto2 = {
      ...directo(),
      viajeros: [{ ...VIAJERO, fechaNacimiento: `${anio - 5}-01-01` }],
    };
    expect(
      await codigoDeError(sinAdulto.servicio.pagarDirecto('c1', dto2 as never)),
    ).toBe('REGLAS_VIAJEROS');
    const ajena = crear({ tarjetaPropia: false });
    expect(
      await codigoDeError(ajena.servicio.pagarDirecto('c1', directo())),
    ).toBe('NO_ENCONTRADO');
    for (const x of [menor, repetido, sinAdulto, ajena]) {
      expect(x.dataSource.transaction).not.toHaveBeenCalled();
    }
  });

  it.each([
    [
      'venta cerrada',
      { salidaVuelo: new Date(Date.now() + 30 * 60_000) },
      'VUELO_NO_DISPONIBLE',
    ],
    ['sin cupos', { cuposEconomica: 0 }, 'CUPO_INSUFICIENTE'],
    ['límite de 5 pagados', { pagados: 5 }, 'LIMITE_TIQUETES'],
    ['precio cambiado', { precioEconomica: '90000' }, 'PRECIO_CAMBIADO'],
    ['saldo insuficiente', { saldo: '50000' }, 'SALDO_INSUFICIENTE'],
    ['tarjeta vencida', { tarjetaVencida: true }, 'TARJETA_VENCIDA'],
  ])(
    'directo, %s: no escribe, no cobra y no envía correo',
    async (_d, escenario, esperado) => {
      const { servicio, eventos, correo } = crear(escenario);
      expect(await codigoDeError(servicio.pagarDirecto('c1', directo()))).toBe(
        esperado,
      );
      for (const x of [
        'escribir',
        'insertar pago',
        'actualizar saldo',
        'commit',
      ]) {
        expect(eventos).not.toContain(x);
      }
      expect(correo.enviar).not.toHaveBeenCalled();
    },
  );

  it('el pago con una reserva vencida o ya pagada no escribe nada', async () => {
    const vencida = crear({ reservaVencida: true });
    expect(
      await codigoDeError(vencida.servicio.pagarReservas('c1', reservas())),
    ).toBe('RESERVA_VENCIDA');
    const pagada = crear({ estadoReserva: 'PAGADA' });
    expect(
      await codigoDeError(pagada.servicio.pagarReservas('c1', reservas())),
    ).toBe('RESERVA_NO_PAGABLE');
    for (const x of [vencida, pagada]) {
      expect(x.eventos).not.toContain('escribir');
      expect(x.eventos).not.toContain('bloquear tarjeta');
    }
  });

  it('un fallo del correo no deshace la compra', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { servicio, correo } = crear();
    correo.enviar.mockImplementation(() => {
      throw new Error('sin red');
    });
    await expect(servicio.pagarDirecto('c1', directo())).resolves.toMatchObject(
      {
        total: '100000',
        tarjeta: { tipo: 'CREDITO', ultimos4: '1234' },
      },
    );
  });

  it('un viajero con el mismo correo que el comprador recibe un solo correo', async () => {
    const { servicio, correo } = crear();
    const q = (
      servicio as unknown as { dataSource: { manager: { query: jest.Mock } } }
    ).dataSource.manager.query;
    const original = q.getMockImplementation() as (
      sql: string,
      params: unknown[],
    ) => Promise<unknown>;
    q.mockImplementation((sql: string, params: unknown[]) =>
      sql.includes('SELECT vj.correo')
        ? Promise.resolve([{ correo: ' Camila@Correo.co ' }])
        : original(sql, params),
    );
    await servicio.pagarDirecto('c1', directo());
    expect(correo.enviar).toHaveBeenCalledTimes(1);
  });
});

describe('mensajes del pago', () => {
  it('saldo insuficiente con el tipo de tarjeta y lo que falta', () => {
    expect(mensajeSaldoInsuficiente('CREDITO', '9032', '1200000')).toBe(
      'Tu saldo no alcanza. Con Crédito •••• 9032 te faltan $ 1.200.000 para pagar.',
    );
    expect(mensajeSaldoInsuficiente('DEBITO', '4417', '50000')).toContain(
      'Débito',
    );
  });

  it('tarjeta vencida y reserva no pagable', () => {
    expect(mensajeTarjetaVencida('2288')).toBe(
      'La tarjeta •••• 2288 está vencida. Elige otra tarjeta.',
    );
    expect(mensajeReservaNoPagable('R000123')).toBe(
      'La reserva R000123 ya no se puede pagar.',
    );
  });
});
