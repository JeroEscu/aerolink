import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { CorreoService } from '../correo/correo.service';
import { NoticiasService } from '../noticias/noticias.service';
import { DisponibilidadService } from './disponibilidad.service';
import { ConfirmarFuerzaMayorDto } from './dto/fuerza-mayor.dto';
import { FuerzaMayorService } from './fuerza-mayor.service';

const AHORA = new Date('2026-06-01T17:00:00Z');
const FUTURA = new Date('2026-06-10T15:00:00Z');
/** Sale en 30 minutos: el plazo (1 h antes, nacional) ya pasó. */
const SIN_VENTANA = new Date('2026-06-01T17:30:00Z');

const ID_RESERVA = '00000000-0000-4000-8000-000000000001';
const ID_CLIENTE = '00000000-0000-4000-8000-0000000000c1';
const ID_TIQUETE = '00000000-0000-4000-8000-0000000000a1';
const ID_VIAJERO = '00000000-0000-4000-8000-0000000000b1';
const ID_TARJETA = '00000000-0000-4000-8000-0000000000d1';

function filaTiquete() {
  return {
    id_reserva: ID_RESERVA,
    codigo_reserva: 'R000500',
    id_cliente: ID_CLIENTE,
    comprador_nombres: 'Camila',
    comprador_apellidos: 'Ríos',
    id_tiquete: ID_TIQUETE,
    clase: 'ECONOMICA',
    precio_pagado: '100000',
    porcentaje_descuento: 0,
    id_viajero: ID_VIAJERO,
    clave_documento: 'clave',
    nombres: 'Ana',
    apellidos: 'Pérez',
    fecha_nacimiento: '1990-01-01',
  };
}

function crear(
  opciones: {
    vuelo?: Partial<{ estado: EstadoVuelo; salida: Date; version: number }>;
    ventas?: boolean;
    sinVuelo?: boolean;
    /** Hay una reserva PAGADA con un tiquete sin resolución. */
    conReserva?: boolean;
    /** Respuesta a medida de una sentencia; `undefined` sigue con las de siempre. */
    respuesta?: (sql: string) => unknown;
  } = {},
) {
  const sentencias: string[] = [];
  const query = jest.fn((sql: string) => {
    sentencias.push(sql);
    const propia = opciones.respuesta?.(sql);
    if (propia !== undefined) {
      return Promise.resolve(propia);
    }
    if (sql.includes('FROM vuelo v')) {
      return Promise.resolve([
        {
          codigo_vuelo: 1011,
          tipo: TipoVuelo.NACIONAL,
          estado: EstadoVuelo.PROGRAMADO,
          salida: FUTURA,
          version: 3,
          origen: 'Bogotá',
          zona_origen: 'America/Bogota',
          destino: 'Medellín',
          ...opciones.vuelo,
        },
      ]);
    }
    if (sql.includes('FROM reserva r') && sql.includes('JOIN usuario u')) {
      return Promise.resolve(opciones.conReserva ? [filaTiquete()] : []);
    }
    if (sql.includes('WITH RECURSIVE cadena')) {
      return Promise.resolve([
        {
          id_tiquete: ID_TIQUETE,
          id_tarjeta: ID_TARJETA,
          tipo: 'DEBITO',
          ultimos4: '4417',
        },
      ]);
    }
    if (sql.includes('FROM tarjeta_simulada') && sql.includes('FOR UPDATE')) {
      return Promise.resolve([{ id_tarjeta: ID_TARJETA, saldo: '5000' }]);
    }
    if (sql.includes('SELECT id_reserva FROM reserva')) {
      return Promise.resolve([{ id_reserva: ID_RESERVA }]);
    }
    if (sql.includes('FROM usuario')) {
      return Promise.resolve([{ id_usuario: ID_CLIENTE, correo: 'c@x.co' }]);
    }
    if (sql.includes('FROM viajero')) {
      return Promise.resolve([{ id_viajero: ID_VIAJERO, correo: 'a@x.co' }]);
    }
    if (sql.startsWith('UPDATE')) {
      return Promise.resolve([[], 0]);
    }
    return Promise.resolve([]);
  });
  const manager = { query };
  const dataSource = {
    transaction: jest.fn((...args: unknown[]) =>
      (args[args.length - 1] as (m: unknown) => Promise<unknown>)(manager),
    ),
  };
  const vueloBloqueado = () => ({
    codigoVuelo: 1011,
    tipo: TipoVuelo.NACIONAL,
    estado: EstadoVuelo.PROGRAMADO,
    salida: FUTURA,
    version: 3,
    ...opciones.vuelo,
  });
  const disponibilidad = {
    bloquearVuelos: jest.fn((_m: unknown, codigos: number[]) =>
      Promise.resolve(
        opciones.sinVuelo
          ? []
          : codigos.map((c) => ({ ...vueloBloqueado(), codigoVuelo: c })),
      ),
    ),
    tieneVentas: jest.fn(() => Promise.resolve(opciones.ventas ?? true)),
  };
  const noticias = {
    publicarCancelacion: jest.fn(() => Promise.resolve()),
  };
  const correo = { enviar: jest.fn() };
  const config = {
    getOrThrow: (k: string) =>
      k === 'FRONTEND_URL' ? 'http://localhost:4200/' : '',
  };
  const servicio = new FuerzaMayorService(
    dataSource as unknown as DataSource,
    disponibilidad as unknown as DisponibilidadService,
    noticias as unknown as NoticiasService,
    correo as unknown as CorreoService,
    config as unknown as ConfigService,
  );
  return {
    servicio,
    query,
    sentencias,
    disponibilidad,
    noticias,
    correo,
    dataSource,
  };
}

const dto = (
  extra: Partial<ConfirmarFuerzaMayorDto> = {},
): ConfirmarFuerzaMayorDto => ({
  version: 3,
  motivo: 'HUELGA',
  ...extra,
});

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}

const indiceDe = (sentencias: string[], texto: string): number =>
  sentencias.findIndex((s) => s.includes(texto));

describe('FuerzaMayorService (orden de las comprobaciones, V7, V9)', () => {
  it('versión distinta: 409 VUELO_MODIFICADO antes de mirar nada más, sin escribir ni enviar correos', async () => {
    const { servicio, query, correo, noticias, disponibilidad } = crear();
    const e = await errorDe(
      servicio.confirmar(1011, dto({ version: 2 }), AHORA),
    );
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('VUELO_MODIFICADO');
    expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(noticias.publicarCancelacion).not.toHaveBeenCalled();
  });

  it('vuelo ya no PROGRAMADO (también con la salida pasada): 409 VUELO_NO_EDITABLE antes de las ventas', async () => {
    for (const vuelo of [
      { estado: EstadoVuelo.CANCELADO },
      { estado: EstadoVuelo.REALIZADO },
      { salida: new Date('2026-05-30T00:00:00Z') },
    ]) {
      const { servicio, disponibilidad } = crear({ vuelo });
      const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
      expect(e.codigo).toBe('VUELO_NO_EDITABLE');
      expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
    }
  });

  it('bloquea solo el vuelo que se cancela (el comprador bloquea los nuevos al elegir)', async () => {
    const { servicio, disponibilidad } = crear();
    await servicio.confirmar(1011, dto(), AHORA);
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledTimes(1);
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledWith(
      expect.anything(),
      [1011],
    );
  });

  it('el vuelo que se cancela no existe: 404 sin comprobar nada más', async () => {
    const { servicio, disponibilidad } = crear({ sinVuelo: true });
    const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
    expect(e.estadoHttp).toBe(404);
    expect(disponibilidad.tieneVentas).not.toHaveBeenCalled();
  });

  it('sin ventas: 409 VUELO_SIN_VENTAS con la sugerencia, sin escribir', async () => {
    const { servicio, query, noticias, correo } = crear({ ventas: false });
    const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
    expect(e.codigo).toBe('VUELO_SIN_VENTAS');
    expect(e.message).toContain('Cancelar vuelo');
    expect(query).not.toHaveBeenCalled();
    expect(noticias.publicarCancelacion).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
  });
});

describe('FuerzaMayorService: con ventana no guarda resoluciones (E6)', () => {
  it('F2.3: cancela el vuelo, publica la noticia con el texto del motivo y deja las reservas pagadas pendientes', async () => {
    const { servicio, sentencias, noticias, correo } = crear({
      conReserva: true,
    });
    const r = await servicio.confirmar(1011, dto({ motivo: 'HUELGA' }), AHORA);
    expect(r).toMatchObject({
      codigo: 1011,
      estado: 'CANCELADO',
      version: 4,
      motivo: 'Huelga o paro del personal',
      tituloNoticia: 'Vuelo 1011 cancelado por fuerza mayor',
      sinVentana: false,
      compradoresAvisados: 1,
      reservasPendientes: 1,
      reservasReembolsadas: 0,
      tiquetesReembolsados: 0,
      totalReembolsado: '0',
    });
    expect(noticias.publicarCancelacion).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ motivo: 'Huelga o paro del personal' }),
    );
    expect(sentencias.some((s) => s.startsWith('INSERT'))).toBe(false);
    // Bloquea las reservas pagadas (y sus sillas) aunque no reembolse, pero ninguna tarjeta.
    expect(sentencias.some((s) => s.includes('FROM tarjeta_simulada'))).toBe(
      false,
    );
    expect(
      indiceDe(sentencias, 'ORDER BY id_reserva FOR UPDATE'),
    ).toBeGreaterThan(-1);
    // Aviso al comprador y informativo al viajero.
    expect(correo.enviar).toHaveBeenCalledTimes(2);
  });

  it('CK11: con ventana, después de las reservas bloquea las sillas, anula los check-in y las libera; el vuelo se cancela después', async () => {
    const { servicio, sentencias } = crear({ conReserva: true });
    await servicio.confirmar(1011, dto(), AHORA);
    const reservas = indiceDe(sentencias, 'ORDER BY id_reserva FOR UPDATE');
    const sillas = indiceDe(sentencias, 'FOR UPDATE OF s');
    const anulacion = indiceDe(sentencias, 'UPDATE checkin');
    const vuelo = indiceDe(sentencias, 'UPDATE vuelo SET estado');
    expect(reservas).toBeGreaterThan(-1);
    expect(sillas).toBeGreaterThan(reservas);
    expect(anulacion).toBeGreaterThan(sillas);
    expect(vuelo).toBeGreaterThan(anulacion);
  });

  it('CK11: los correos del aviso y del informativo llevan «Tu pasabordo quedó anulado» solo si había check-in confirmado', async () => {
    const con = crear({
      conReserva: true,
      respuesta: (sql) =>
        sql.startsWith('UPDATE checkin')
          ? [[{ id_tiquete: ID_TIQUETE }], 1]
          : undefined,
    });
    await con.servicio.confirmar(1011, dto(), AHORA);
    const htmlCon = con.correo.enviar.mock.calls.map(
      (c) => (c as unknown as [{ html: string }])[0].html,
    );
    expect(htmlCon).toHaveLength(2);
    expect(
      htmlCon.every((h) => h.includes('Tu pasabordo quedó anulado.')),
    ).toBe(true);

    const sin = crear({ conReserva: true });
    await sin.servicio.confirmar(1011, dto(), AHORA);
    const htmlSin = sin.correo.enviar.mock.calls.map(
      (c) => (c as unknown as [{ html: string }])[0].html,
    );
    expect(htmlSin.some((h) => h.includes('pasabordo'))).toBe(false);
  });

  it('con «Otro» el motivo es el texto escrito', async () => {
    const { servicio, noticias } = crear();
    const r = await servicio.confirmar(
      1011,
      dto({ motivo: 'OTRO', otroMotivo: 'Cierre por la visita oficial' }),
      AHORA,
    );
    expect(r.motivo).toBe('Cierre por la visita oficial');
    expect(noticias.publicarCancelacion).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ motivo: 'Cierre por la visita oficial' }),
    );
  });

  it('en el instante exacto del plazo ya no hay ventana; un milisegundo antes sí', async () => {
    const salida = new Date('2026-06-01T18:00:00Z'); // plazo = 17:00:00Z
    const justo = crear({ vuelo: { salida } });
    expect(
      (await justo.servicio.confirmar(1011, dto(), AHORA)).sinVentana,
    ).toBe(true);
    const antes = crear({ vuelo: { salida } });
    expect(
      (
        await antes.servicio.confirmar(
          1011,
          dto(),
          new Date(AHORA.getTime() - 1),
        )
      ).sinVentana,
    ).toBe(false);
  });

  it('sin reservas pagadas (solo RESERVADA vigentes) no queda nada pendiente', async () => {
    const { servicio, correo } = crear({ conReserva: false });
    const r = await servicio.confirmar(1011, dto(), AHORA);
    expect(r.reservasPendientes).toBe(0);
    expect(r.compradoresAvisados).toBe(0);
    expect(correo.enviar).not.toHaveBeenCalled();
  });
});

describe('FuerzaMayorService: sin ventana reembolsa de inmediato (E7; X16, W6)', () => {
  const sinVentana = { vuelo: { salida: SIN_VENTANA }, conReserva: true };

  it('F2.4: bloquea vuelo, luego reservas, luego tarjetas, y solo después escribe; encadena el saldo', async () => {
    const { servicio, sentencias, disponibilidad } = crear(sinVentana);
    const r = await servicio.confirmar(1011, dto(), AHORA);

    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledTimes(1);
    const reservas = indiceDe(sentencias, 'SELECT id_reserva FROM reserva');
    const tarjetas = indiceDe(sentencias, 'FROM tarjeta_simulada');
    const resoluciones = indiceDe(
      sentencias,
      'INSERT INTO resolucion_afectacion',
    );
    const movimiento = indiceDe(
      sentencias,
      'INSERT INTO movimiento_financiero',
    );
    const saldo = indiceDe(sentencias, 'UPDATE tarjeta_simulada');
    expect(reservas).toBeGreaterThan(-1);
    expect(tarjetas).toBeGreaterThan(reservas);
    expect(resoluciones).toBeGreaterThan(tarjetas);
    expect(movimiento).toBeGreaterThan(resoluciones);
    expect(saldo).toBeGreaterThan(movimiento);
    expect(sentencias[reservas]).toContain('ORDER BY id_reserva FOR UPDATE');
    // CK11: entre las reservas y las tarjetas, las sillas (BD-6).
    const sillas = indiceDe(sentencias, 'FOR UPDATE OF s');
    expect(sillas).toBeGreaterThan(reservas);
    expect(tarjetas).toBeGreaterThan(sillas);
    // El vuelo se cancela después de reembolsar, en la misma transacción.
    expect(indiceDe(sentencias, 'UPDATE vuelo SET estado')).toBeGreaterThan(
      saldo,
    );

    expect(r).toMatchObject({
      sinVentana: true,
      reservasPendientes: 0,
      reservasReembolsadas: 1,
      tiquetesReembolsados: 1,
      totalReembolsado: '100000',
    });
  });

  it('el reembolso inmediato es automático y deja el saldo en 105000', async () => {
    const { servicio, query } = crear(sinVentana);
    await servicio.confirmar(1011, dto(), AHORA);
    const resolucion = query.mock.calls.find((c) =>
      (c as unknown as string[])[0].includes('INSERT INTO resolucion'),
    ) as unknown as [string, unknown[]];
    expect(resolucion[1][0]).toBe('REINTEGRAR');
    expect(resolucion[1][1]).toBe(true);
    const movimiento = query.mock.calls.find((c) =>
      (c as unknown as string[])[0].includes('INSERT INTO movimiento'),
    ) as unknown as [string, unknown[]];
    expect(movimiento[1]).toEqual([ID_TARJETA, ID_RESERVA, '100000', '105000']);
  });

  it('sin ventana no sale el aviso ni el informativo: solo el correo del reembolso', async () => {
    const { servicio, correo } = crear(sinVentana);
    await servicio.confirmar(1011, dto(), AHORA);
    const asuntos = correo.enviar.mock.calls.map(
      (c) => (c as unknown as [{ asunto: string }])[0].asunto,
    );
    expect(asuntos).toHaveLength(2);
    expect(asuntos.every((a) => a.startsWith('Cancelamos el vuelo 1011'))).toBe(
      true,
    );
  });

  it('CK11: los correos del reembolso inmediato (comprador y viajero) llevan la línea del pasabordo anulado', async () => {
    const { servicio, correo } = crear({
      ...sinVentana,
      respuesta: (sql) =>
        sql.startsWith('UPDATE checkin')
          ? [[{ id_tiquete: ID_TIQUETE }], 1]
          : undefined,
    });
    await servicio.confirmar(1011, dto(), AHORA);
    const html = correo.enviar.mock.calls.map(
      (c) => (c as unknown as [{ html: string }])[0].html,
    );
    expect(html).toHaveLength(2);
    expect(html.every((h) => h.includes('Tu pasabordo quedó anulado.'))).toBe(
      true,
    );
  });

  it('una tarjeta que ya no existe al bloquear: 409 CONFLICTO sin escribir ni enviar', async () => {
    const { servicio, sentencias, correo } = crear({
      ...sinVentana,
      respuesta: (sql) =>
        sql.includes('FROM tarjeta_simulada') && sql.includes('FOR UPDATE')
          ? []
          : undefined,
    });
    const e = await errorDe(servicio.confirmar(1011, dto(), AHORA));
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('CONFLICTO');
    expect(sentencias.some((s) => s.startsWith('INSERT'))).toBe(false);
    // La anulación del check-in ya corrió dentro de la transacción (se deshace con ella);
    // el dinero y el vuelo no se tocan.
    expect(sentencias.some((s) => s.startsWith('UPDATE tarjeta'))).toBe(false);
    expect(sentencias.some((s) => s.startsWith('UPDATE vuelo'))).toBe(false);
    expect(correo.enviar).not.toHaveBeenCalled();
  });
});

describe('FuerzaMayorService: correos después del COMMIT', () => {
  it('si falla algo en la transacción no sale ningún correo', async () => {
    const { servicio, correo } = crear({
      respuesta: (sql) => {
        if (sql.includes('UPDATE vuelo SET estado')) {
          throw new Error('falló la base');
        }
        return undefined;
      },
    });
    await expect(servicio.confirmar(1011, dto(), AHORA)).rejects.toThrow(
      'falló la base',
    );
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('un fallo al enviar no deshace la cancelación', async () => {
    const { servicio, correo } = crear({ conReserva: true });
    correo.enviar.mockImplementation(() => {
      throw new Error('sin red');
    });
    const r = await servicio.confirmar(1011, dto(), AHORA);
    expect(r.estado).toBe('CANCELADO');
  });
});
