import { Logger } from '@nestjs/common';
import { ErrorApi } from '../common/errores/error-api';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ConfirmarReservaDto } from './dto/confirmar-reserva.dto';
import { CotizarReservaDto } from './dto/cotizar-reserva.dto';
import { ReservasService } from './reservas.service';

/**
 * Orden y reglas del servicio sin HTTP ni base de datos (ARQ-2). Una base falsa
 * responde por el texto de la consulta y deja la lista de lo que se ejecutó.
 */

const HORA = 3_600_000;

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
  salidaVuelo?: Date;
  cuposEconomica?: number;
  yaReservados?: number;
  precioEconomica?: string;
}

function crear(e: Escenario = {}) {
  const eventos: string[] = [];
  const consultas: string[] = [];
  const query = jest.fn((sql: string): Promise<unknown> => {
    consultas.push(sql);
    if (sql.includes('SELECT now()')) {
      return Promise.resolve([{ ahora: new Date() }]);
    }
    if (sql.includes('fecha_nacimiento::text')) {
      return Promise.resolve([
        { fecha_nacimiento: e.fechaNacimientoCliente ?? '1990-05-20' },
      ]);
    }
    if (sql.includes('FROM vuelo v')) {
      eventos.push('leer vuelos');
      return Promise.resolve([
        {
          codigo_vuelo: 1001,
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
          precio_economica: e.precioEconomica ?? '100000',
          precio_primera: '200000',
        },
      ]);
    }
    if (sql.includes('count(*)::int')) {
      return Promise.resolve([{ n: e.yaReservados ?? 0 }]);
    }
    if (sql.includes('unnest')) {
      return Promise.resolve([]);
    }
    if (sql.includes('nextval')) {
      return Promise.resolve([{ n: '7' }]);
    }
    if (sql.includes('INSERT INTO reserva')) {
      eventos.push('insertar reserva');
      return Promise.resolve([{ id_reserva: 'r1' }]);
    }
    if (sql.includes('INSERT INTO viajero')) {
      return Promise.resolve([{ id_viajero: 'vj1' }]);
    }
    if (sql.includes('SELECT correo')) {
      return Promise.resolve([{ correo: 'camila@correo.co' }]);
    }
    return Promise.resolve([]);
  });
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
    detalle: jest.fn(() =>
      Promise.resolve({
        id: 'r1',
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
  const servicio = new ReservasService(
    dataSource as never,
    disponibilidad as never,
    misViajes as never,
    correo as never,
  );
  return { servicio, eventos, consultas, dataSource, disponibilidad, correo };
}

const cuerpoConfirmar = (
  cambios: Partial<ConfirmarReservaDto> = {},
): ConfirmarReservaDto =>
  ({
    vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '100000' }],
    viajeros: [VIAJERO],
    ...cambios,
  }) as ConfirmarReservaDto;

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = (await promesa.catch((e: unknown) => e)) as ErrorApi;
  expect(error).toBeInstanceOf(ErrorApi);
  return error.codigo;
}

describe('ReservasService.confirmar (ARQ-2, BD-6)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rechaza un documento repetido sin tocar la base', async () => {
    const { servicio, dataSource, consultas } = crear();
    const codigo = await codigoDeError(
      servicio.confirmar(
        'c1',
        cuerpoConfirmar({ viajeros: [VIAJERO, { ...VIAJERO }] as never }),
      ),
    );
    expect(codigo).toBe('VALIDACION');
    expect(consultas).toHaveLength(0);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rechaza la falta de un adulto sin tocar la base', async () => {
    const { servicio, dataSource, consultas } = crear();
    const hoy = new Date().getUTCFullYear();
    const codigo = await codigoDeError(
      servicio.confirmar(
        'c1',
        cuerpoConfirmar({
          viajeros: [
            { ...VIAJERO, fechaNacimiento: `${hoy - 5}-01-01` },
          ] as never,
        }),
      ),
    );
    expect(codigo).toBe('REGLAS_VIAJEROS');
    expect(consultas).toHaveLength(0);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('un cliente menor de edad se rechaza antes de abrir la transacción', async () => {
    const hoy = new Date().getUTCFullYear();
    const { servicio, dataSource } = crear({
      fechaNacimientoCliente: `${hoy - 10}-06-01`,
    });
    const codigo = await codigoDeError(
      servicio.confirmar('c1', cuerpoConfirmar()),
    );
    expect(codigo).toBe('MENOR_DE_EDAD');
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('bloquea los vuelos antes de leerlos y envía el correo después del commit', async () => {
    const { servicio, eventos, correo } = crear();
    const r = await servicio.confirmar('c1', cuerpoConfirmar());
    expect(r.reservas).toHaveLength(1);
    expect(eventos).toEqual([
      'abrir transacción',
      'bloquear vuelos',
      'leer vuelos',
      'insertar reserva',
      'commit',
      'enviar correo',
    ]);
    expect(correo.enviar).toHaveBeenCalledWith(
      expect.objectContaining({ para: 'camila@correo.co' }),
    );
  });

  it('con dos vuelos los bloquea todos juntos antes de leer', async () => {
    const { servicio, disponibilidad } = crear();
    await expect(
      servicio.confirmar(
        'c1',
        cuerpoConfirmar({
          vuelos: [
            { codigo: 1050, clase: 'ECONOMICA', precioTiquete: '100000' },
            { codigo: 1001, clase: 'ECONOMICA', precioTiquete: '100000' },
          ] as never,
        }),
      ),
    ).rejects.toBeInstanceOf(ErrorApi);
    // El vuelo 1050 no existe en la base falsa: el orden pedido no cambia el bloqueo.
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledWith(
      expect.anything(),
      [1050, 1001],
    );
  });

  it.each([
    [
      'venta cerrada',
      { salidaVuelo: new Date(Date.now() + 30 * 60_000) },
      'VUELO_NO_DISPONIBLE',
    ],
    ['sin cupos', { cuposEconomica: 0 }, 'CUPO_INSUFICIENTE'],
    ['límite de 5', { yaReservados: 5 }, 'LIMITE_TIQUETES'],
    ['precio cambiado', { precioEconomica: '90000' }, 'PRECIO_CAMBIADO'],
  ])('%s: no crea nada y no envía correo', async (_d, escenario, esperado) => {
    const { servicio, eventos, correo } = crear(escenario);
    const codigo = await codigoDeError(
      servicio.confirmar('c1', cuerpoConfirmar()),
    );
    expect(codigo).toBe(esperado);
    expect(eventos).not.toContain('insertar reserva');
    expect(eventos).not.toContain('commit');
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('un fallo del correo no deshace la reserva', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { servicio, correo } = crear();
    correo.enviar.mockImplementation(() => {
      throw new Error('sin red');
    });
    await expect(
      servicio.confirmar('c1', cuerpoConfirmar()),
    ).resolves.toMatchObject({ reservas: [{ codigo: 'R000007' }] });
  });
});

describe('ReservasService.cotizar', () => {
  const cuerpo = {
    pasajeros: 2,
    vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
  } as CotizarReservaDto;

  it('comprueba la edad antes de consultar vuelos', async () => {
    const hoy = new Date().getUTCFullYear();
    const { servicio, eventos } = crear({
      fechaNacimientoCliente: `${hoy - 10}-06-01`,
    });
    expect(await codigoDeError(servicio.cotizar('c1', cuerpo))).toBe(
      'MENOR_DE_EDAD',
    );
    expect(eventos).not.toContain('leer vuelos');
  });

  it('no abre transacción ni bloquea vuelos', async () => {
    const { servicio, dataSource, disponibilidad } = crear();
    const r = await servicio.cotizar('c1', cuerpo);
    expect(r.total).toBe('200000');
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(disponibilidad.bloquearVuelos).not.toHaveBeenCalled();
  });

  it('con una clase sin cupo para todos los pasajeros responde CUPO_INSUFICIENTE', async () => {
    const { servicio } = crear({ cuposEconomica: 1 });
    expect(await codigoDeError(servicio.cotizar('c1', cuerpo))).toBe(
      'CUPO_INSUFICIENTE',
    );
  });
});
