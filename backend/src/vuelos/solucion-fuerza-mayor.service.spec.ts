import { DataSource, QueryFailedError } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoResolucion } from '../common/enums/tipo-resolucion.enum';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CuerpoError, ErrorApi } from '../common/errores/error-api';
import { CorreoService } from '../correo/correo.service';
import { DisponibilidadService } from './disponibilidad.service';
import { ConfirmarSolucionDto } from './dto/solucion.dto';
import {
  MENSAJE_NO_NECESITA_SOLUCION,
  MENSAJE_YA_RESUELTA,
  SolucionFuerzaMayorService,
  mensajePlazoVencido,
} from './solucion-fuerza-mayor.service';

/** Salida a las 15:00 UTC; el plazo nacional es 1 h antes. */
const SALIDA = new Date('2026-06-10T15:00:00Z');
const PLAZO = new Date('2026-06-10T14:00:00Z');
const AHORA = new Date('2026-06-05T12:00:00Z');

const ID_RESERVA = '00000000-0000-4000-8000-000000000001';
const ID_CLIENTE = '00000000-0000-4000-8000-0000000000c1';
const T1 = '00000000-0000-4000-8000-0000000000a1';
const T2 = '00000000-0000-4000-8000-0000000000a2';
const V1 = '00000000-0000-4000-8000-0000000000b1';
const V2 = '00000000-0000-4000-8000-0000000000b2';
const ID_TARJETA = '00000000-0000-4000-8000-0000000000d1';
const ID_NUEVA = '00000000-0000-4000-8000-0000000000e1';

const filaTiquete = (
  id: string,
  viajero: string,
  precio: string,
  clave: string,
) => ({
  id_reserva: ID_RESERVA,
  codigo_reserva: 'R000500',
  id_cliente: ID_CLIENTE,
  comprador_nombres: 'Camila',
  comprador_apellidos: 'Ríos',
  id_tiquete: id,
  clase: 'ECONOMICA',
  precio_pagado: precio,
  porcentaje_descuento: 0,
  id_viajero: viajero,
  clave_documento: clave,
  nombres: 'Ana',
  apellidos: 'Pérez',
  fecha_nacimiento: '1990-01-01',
});

interface Opciones {
  vuelo?: Partial<{
    estado: EstadoVuelo;
    tipo: TipoVuelo;
    salida: Date;
  }>;
  sinResolucion?: boolean;
  sinReserva?: boolean;
  /** Candidatos que devuelve la base. */
  candidatos?: { codigo: number; cupos?: number }[];
  /** Documentos activos de otros clientes por vuelo. */
  documentos?: { codigo_vuelo: number; claves: string[] }[];
  ocupacion?: { codigo_vuelo: number; tiquetes_pagados: number }[];
  /** Error que lanza el INSERT de resoluciones. */
  falla?: Error;
  sinTarjeta?: boolean;
}

function crear(opciones: Opciones = {}) {
  const orden: string[] = [];
  const sentencias: { sql: string; parametros: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros: unknown[] = []) => {
    sentencias.push({ sql, parametros });
    orden.push(sql);
    if (sql.includes('AS sin_resolucion')) {
      return Promise.resolve(
        opciones.sinReserva
          ? []
          : [
              {
                codigo_reserva: 'R000500',
                codigo_vuelo: 1020,
                tipo: TipoVuelo.NACIONAL,
                estado: EstadoVuelo.CANCELADO,
                salida: SALIDA,
                id_origen: 'O1',
                origen: 'Bogotá',
                zona_origen: 'America/Bogota',
                id_destino: 'D1',
                destino: 'Medellín',
                sin_resolucion: opciones.sinResolucion ?? true,
                ...opciones.vuelo,
              },
            ],
      );
    }
    if (sql.includes('FROM reserva') && sql.includes('FOR UPDATE')) {
      return Promise.resolve(
        opciones.sinReserva ? [] : [{ id_reserva: ID_RESERVA }],
      );
    }
    if (sql.includes('FROM reserva r') && sql.includes('JOIN usuario u')) {
      return Promise.resolve([
        filaTiquete(T1, V1, '100000', 'clave1'),
        filaTiquete(T2, V2, '50000', 'clave2'),
      ]);
    }
    if (sql.includes('WITH RECURSIVE cadena')) {
      return Promise.resolve(
        opciones.sinTarjeta
          ? []
          : [T1, T2].map((id) => ({
              id_tiquete: id,
              id_tarjeta: ID_TARJETA,
              tipo: 'DEBITO',
              ultimos4: '4417',
            })),
      );
    }
    if (sql.includes('FROM vuelo c')) {
      return Promise.resolve(
        (opciones.candidatos ?? [{ codigo: 1021 }]).map((c) => ({
          codigo_vuelo: c.codigo,
          tipo: TipoVuelo.NACIONAL,
          salida: new Date('2026-06-11T15:00:00Z'),
          id_origen: 'O1',
          id_destino: 'D1',
          origen: 'Bogotá',
          zona_origen: 'America/Bogota',
          destino: 'Medellín',
          cupos_economica: c.cupos ?? 10,
          cupos_primera: 5,
        })),
      );
    }
    if (sql.includes('tiquetes_pagados')) {
      return Promise.resolve(opciones.ocupacion ?? []);
    }
    if (sql.includes('array_agg')) {
      return Promise.resolve(opciones.documentos ?? []);
    }
    if (sql.includes('FROM noticia')) {
      return Promise.resolve([
        {
          contenido:
            'Bogotá → Medellín\nSale el 10/06/2026 a las 10:00 · Bogotá, UTC-5\nMotivo: Huelga o paro del personal',
        },
      ]);
    }
    if (sql.includes('nextval')) {
      return Promise.resolve([{ n: '510' }]);
    }
    if (sql.includes('INSERT INTO reserva')) {
      return Promise.resolve([
        { id_reserva: ID_NUEVA, codigo_reserva: 'R000510' },
      ]);
    }
    if (
      sql.includes('INSERT INTO resolucion_afectacion') &&
      opciones.falla &&
      !sql.includes('REINTEGRAR')
    ) {
      return Promise.reject(opciones.falla);
    }
    if (sql.includes('FROM tarjeta_simulada') && sql.includes('FOR UPDATE')) {
      return Promise.resolve([{ id_tarjeta: ID_TARJETA, saldo: '5000' }]);
    }
    if (sql.includes('FROM usuario')) {
      return Promise.resolve([{ correo: 'camila@correo.co' }]);
    }
    if (sql.includes('FROM viajero')) {
      return Promise.resolve([
        { id_viajero: V1, correo: 'camila@correo.co' },
        { id_viajero: V2, correo: 'beto@correo.co' },
      ]);
    }
    return Promise.resolve([]);
  });
  const manager = { query };
  const dataSource = {
    transaction: jest.fn((...args: unknown[]) =>
      (args[args.length - 1] as (m: unknown) => Promise<unknown>)(manager),
    ),
  };
  const disponibilidad = {
    bloquearVuelos: jest.fn((_m: unknown, codigos: number[]) => {
      orden.push(`VUELOS:${codigos.join(',')}`);
      return Promise.resolve(codigos.map((c) => ({ codigoVuelo: c })));
    }),
  };
  const correo = { enviar: jest.fn() };
  const servicio = new SolucionFuerzaMayorService(
    dataSource as unknown as DataSource,
    disponibilidad as unknown as DisponibilidadService,
    correo as unknown as CorreoService,
  );
  const posicion = (texto: string, desde = 0) =>
    orden.findIndex((s, i) => i >= desde && s.includes(texto));
  return { servicio, orden, sentencias, disponibilidad, correo, posicion };
}

const cuerpo = (
  soluciones: {
    idTiquete: string;
    tipo: TipoResolucion;
    codigoVueloNuevo?: number;
  }[],
): ConfirmarSolucionDto => ({ soluciones });

const MIXTA = cuerpo([
  { idTiquete: T1, tipo: TipoResolucion.REPROGRAMAR, codigoVueloNuevo: 1021 },
  { idTiquete: T2, tipo: TipoResolucion.REINTEGRAR },
]);

async function falla(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (e) {
    return e as ErrorApi;
  }
  throw new Error('Debía fallar');
}

describe('mensajePlazoVencido (clarificación 1)', () => {
  it('lleva el tipo y los últimos 4 de la tarjeta', () => {
    expect(mensajePlazoVencido(TipoTarjeta.DEBITO, '4417')).toBe(
      'Se venció el plazo para elegir. Reembolsaremos todo a Débito •••• 4417 en los próximos minutos.',
    );
    expect(mensajePlazoVencido(TipoTarjeta.CREDITO, '0001')).toContain(
      'Crédito •••• 0001',
    );
  });
});

describe('SolucionFuerzaMayorService.obtener (E10)', () => {
  it('arma la página con el motivo, el plazo, la tarjeta y los viajeros', async () => {
    const { servicio } = crear();
    const p = await servicio.obtener(ID_RESERVA, ID_CLIENTE, AHORA);
    expect(p).toMatchObject({
      idReserva: ID_RESERVA,
      codigoReserva: 'R000500',
      motivo: 'Huelga o paro del personal',
      plazo: PLAZO.toISOString(),
      tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      incluyeMenor: false,
      vuelo: { codigo: 1020, origen: 'Bogotá', destino: 'Medellín' },
    });
    expect(p.viajeros.map((v) => v.idTiquete)).toEqual([T1, T2]);
    expect(p.candidatos).toHaveLength(1);
    expect(p.candidatos[0]).toMatchObject({
      codigo: 1021,
      accion: 'REPROGRAMAR',
      cupos: { ECONOMICA: 10, PRIMERA: 5 },
    });
  });

  it('no ofrece a un viajero el candidato donde su documento ya tiene tiquete (J4) ni donde el comprador llegó al máximo (RF-20)', async () => {
    const { servicio } = crear({
      candidatos: [{ codigo: 1021 }, { codigo: 1022 }],
      documentos: [{ codigo_vuelo: 1021, claves: ['clave1'] }],
      ocupacion: [{ codigo_vuelo: 1022, tiquetes_pagados: 5 }],
    });
    const p = await servicio.obtener(ID_RESERVA, ID_CLIENTE, AHORA);
    expect(p.viajeros[0].vuelosNoDisponibles).toEqual([1021, 1022]);
    expect(p.viajeros[1].vuelosNoDisponibles).toEqual([1022]);
    expect(JSON.stringify(p)).not.toContain('clave1');
  });

  it('una reserva ajena, inexistente o no pagada: 404', async () => {
    const { servicio } = crear({ sinReserva: true });
    const e = await falla(servicio.obtener(ID_RESERVA, ID_CLIENTE, AHORA));
    expect(e.estadoHttp).toBe(404);
  });

  it('un vuelo que no está cancelado: 409 SOLUCION_NO_DISPONIBLE', async () => {
    const { servicio } = crear({ vuelo: { estado: EstadoVuelo.PROGRAMADO } });
    const e = await falla(servicio.obtener(ID_RESERVA, ID_CLIENTE, AHORA));
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'SOLUCION_NO_DISPONIBLE',
    });
    expect(e.message).toBe(MENSAJE_NO_NECESITA_SOLUCION);
  });

  it('una reserva ya resuelta: 409 SOLUCION_NO_DISPONIBLE «Esta compra ya tiene solución.»', async () => {
    const { servicio } = crear({ sinResolucion: false });
    const e = await falla(servicio.obtener(ID_RESERVA, ID_CLIENTE, AHORA));
    expect(e.codigo).toBe('SOLUCION_NO_DISPONIBLE');
    expect(e.message).toBe(MENSAJE_YA_RESUELTA);
  });

  it('plazo: 1 ms antes sigue vigente; en el plazo exacto y después, 409 PLAZO_VENCIDO con el texto exacto', async () => {
    const { servicio } = crear();
    await expect(
      servicio.obtener(ID_RESERVA, ID_CLIENTE, new Date(PLAZO.getTime() - 1)),
    ).resolves.toBeDefined();
    for (const ahora of [PLAZO, new Date(PLAZO.getTime() + 60_000)]) {
      const e = await falla(servicio.obtener(ID_RESERVA, ID_CLIENTE, ahora));
      expect(e).toMatchObject({ estadoHttp: 409, codigo: 'PLAZO_VENCIDO' });
      expect(e.message).toBe(
        'Se venció el plazo para elegir. Reembolsaremos todo a Débito •••• 4417 en los próximos minutos.',
      );
    }
  });

  it('el plazo de un vuelo internacional es 3 h antes', async () => {
    const { servicio } = crear({ vuelo: { tipo: TipoVuelo.INTERNACIONAL } });
    // 2 h antes de la salida: nacional aún estaría fuera de plazo; internacional ya.
    const e = await falla(
      servicio.obtener(
        ID_RESERVA,
        ID_CLIENTE,
        new Date(SALIDA.getTime() - 3 * 3_600_000),
      ),
    );
    expect(e.codigo).toBe('PLAZO_VENCIDO');
    await expect(
      servicio.obtener(
        ID_RESERVA,
        ID_CLIENTE,
        new Date(SALIDA.getTime() - 3 * 3_600_000 - 1),
      ),
    ).resolves.toBeDefined();
  });

  it('una reserva sin la tarjeta del pago: 409 CONFLICTO', async () => {
    const { servicio } = crear({ sinTarjeta: true });
    const e = await falla(servicio.obtener(ID_RESERVA, ID_CLIENTE, AHORA));
    expect(e).toMatchObject({ estadoHttp: 409, codigo: 'CONFLICTO' });
  });
});

describe('SolucionFuerzaMayorService.confirmar (E6, X16, W6)', () => {
  it('bloquea vuelos → reserva → relectura → candidatos → escrituras → tarjetas con ese orden', async () => {
    const { servicio, posicion } = crear();
    const r = await servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA);

    const vuelos = posicion('VUELOS:1021');
    const reserva = posicion('FOR UPDATE');
    const relectura = posicion('AS sin_resolucion');
    const candidatos = posicion('FROM vuelo c');
    const insertReserva = posicion('INSERT INTO reserva');
    const insertTiquete = posicion('INSERT INTO tiquete');
    const insertResolucion = posicion('INSERT INTO resolucion_afectacion');
    const tarjeta = posicion('FROM tarjeta_simulada');
    const insertMovimiento = posicion('INSERT INTO movimiento_financiero');
    expect(vuelos).toBe(0);
    expect(reserva).toBeGreaterThan(vuelos);
    expect(relectura).toBeGreaterThan(reserva);
    expect(candidatos).toBeGreaterThan(relectura);
    expect(insertReserva).toBeGreaterThan(candidatos);
    expect(insertTiquete).toBeGreaterThan(insertReserva);
    expect(insertResolucion).toBeGreaterThan(insertTiquete);
    expect(tarjeta).toBeGreaterThan(insertResolucion);
    expect(insertMovimiento).toBeGreaterThan(tarjeta);

    expect(r).toEqual({
      idReserva: ID_RESERVA,
      codigoReserva: 'R000500',
      reprogramados: 1,
      reubicados: 0,
      reembolsados: 1,
      totalReembolsado: '50000',
      reservasNuevas: [
        { id: ID_NUEVA, codigoReserva: 'R000510', codigoVuelo: 1021 },
      ],
    });
  });

  it('las resoluciones trasladadas se guardan con automatica = false y las reembolsadas también', async () => {
    const { servicio, sentencias } = crear();
    await servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA);
    const inserts = sentencias.filter((s) =>
      s.sql.includes('INSERT INTO resolucion_afectacion'),
    );
    expect(inserts).toHaveLength(2);
    expect(inserts[0].sql).toContain('false');
    expect(inserts[0].parametros).toEqual([[T1], ['REPROGRAMAR'], [1021]]);
    // El de los reembolsos va por `aplicarReembolsos` con automatica = false.
    expect(inserts[1].parametros).toEqual([
      'REINTEGRAR',
      false,
      [T2],
      ['50000'],
    ]);
  });

  it('solo reembolsa: no bloquea ningún vuelo ni crea reservas', async () => {
    const { servicio, disponibilidad, posicion } = crear();
    const r = await servicio.confirmar(
      ID_RESERVA,
      ID_CLIENTE,
      cuerpo([
        { idTiquete: T1, tipo: TipoResolucion.REINTEGRAR },
        { idTiquete: T2, tipo: TipoResolucion.REINTEGRAR },
      ]),
      AHORA,
    );
    expect(disponibilidad.bloquearVuelos).not.toHaveBeenCalled();
    expect(posicion('INSERT INTO reserva')).toBe(-1);
    expect(r).toMatchObject({
      reembolsados: 2,
      totalReembolsado: '150000',
      reservasNuevas: [],
    });
  });

  it('bloquea los vuelos nuevos en orden ascendente de código y sin repetir', async () => {
    const { servicio, disponibilidad } = crear({
      candidatos: [{ codigo: 1021 }, { codigo: 1025 }],
    });
    await servicio.confirmar(
      ID_RESERVA,
      ID_CLIENTE,
      cuerpo([
        {
          idTiquete: T1,
          tipo: TipoResolucion.REPROGRAMAR,
          codigoVueloNuevo: 1025,
        },
        {
          idTiquete: T2,
          tipo: TipoResolucion.REPROGRAMAR,
          codigoVueloNuevo: 1021,
        },
      ]),
      AHORA,
    );
    expect(disponibilidad.bloquearVuelos).toHaveBeenCalledWith(
      expect.anything(),
      [1021, 1025],
    );
  });

  it('el correo sale después del COMMIT: al comprador y al viajero con otro correo', async () => {
    const { servicio, correo } = crear();
    await servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA);
    const destinos = correo.enviar.mock.calls.map(
      (c: [{ para: string }]) => c[0].para,
    );
    expect(destinos).toEqual(['camila@correo.co', 'beto@correo.co']);
  });

  it('una solución incompleta: 400 en soluciones, sin escribir ni enviar correo', async () => {
    const { servicio, correo, posicion } = crear();
    const e = await falla(
      servicio.confirmar(
        ID_RESERVA,
        ID_CLIENTE,
        cuerpo([{ idTiquete: T1, tipo: TipoResolucion.REINTEGRAR }]),
        AHORA,
      ),
    );
    expect(e.estadoHttp).toBe(400);
    expect(e.errores).toEqual([
      {
        campo: 'soluciones',
        mensaje: 'Elige la solución de todos los viajeros.',
      },
    ]);
    expect(posicion('INSERT')).toBe(-1);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('un vuelo nuevo sin cupo: 409 CUPO_INSUFICIENTE con el vuelo, sin escribir', async () => {
    const { servicio, posicion } = crear({
      candidatos: [{ codigo: 1021, cupos: 0 }],
    });
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    );
    expect(e).toMatchObject({ estadoHttp: 409, codigo: 'CUPO_INSUFICIENTE' });
    expect(e.message).toBe(
      'El vuelo 1021 tiene 0 cupos libres en económica y elegiste 1.',
    );
    expect(posicion('INSERT')).toBe(-1);
  });

  it('un vuelo que no es candidato: 400 en la solución', async () => {
    const { servicio } = crear({ candidatos: [] });
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    );
    expect(e.estadoHttp).toBe(400);
    expect(e.errores?.map((x) => x.campo)).toEqual(['soluciones[0]']);
  });

  it('plazo vencido: 409 PLAZO_VENCIDO y no escribe nada', async () => {
    const { servicio, posicion } = crear();
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, PLAZO),
    );
    expect(e.codigo).toBe('PLAZO_VENCIDO');
    expect(posicion('INSERT')).toBe(-1);
  });

  it('una reserva que otro ya resolvió (la relectura la ve resuelta): 409 «Esta compra ya tiene solución.»', async () => {
    const { servicio, posicion } = crear({ sinResolucion: false });
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    );
    expect(e.codigo).toBe('SOLUCION_NO_DISPONIBLE');
    expect(e.message).toBe(MENSAJE_YA_RESUELTA);
    expect(posicion('INSERT')).toBe(-1);
  });

  it('una reserva ajena: 404 sin leer nada más', async () => {
    const { servicio, posicion } = crear({ sinReserva: true });
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    );
    expect(e.estadoHttp).toBe(404);
    expect(posicion('AS sin_resolucion')).toBe(-1);
  });

  it('un choque con la única de resolucion_afectacion (23505) es 409 SOLUCION_NO_DISPONIBLE', async () => {
    const duplicado = new QueryFailedError(
      'INSERT',
      [],
      Object.assign(new Error('duplicate key'), { code: '23505' }),
    );
    const { servicio, correo } = crear({ falla: duplicado });
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'SOLUCION_NO_DISPONIBLE',
    });
    expect(e.message).toBe(MENSAJE_YA_RESUELTA);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('otro error de la base no se traduce', async () => {
    const { servicio } = crear({ falla: new Error('se cayó') });
    await expect(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    ).rejects.toThrow('se cayó');
  });

  it('un fallo del envío no deshace la solución', async () => {
    const { servicio, correo } = crear();
    correo.enviar.mockImplementation(() => {
      throw new Error('proveedor caído');
    });
    await expect(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    ).resolves.toMatchObject({ reembolsados: 1 });
  });

  it('el error de la API trae el formato único (estadoHttp y código)', async () => {
    const { servicio } = crear({ sinResolucion: false });
    const e = await falla(
      servicio.confirmar(ID_RESERVA, ID_CLIENTE, MIXTA, AHORA),
    );
    const cuerpoError: Pick<CuerpoError, 'estadoHttp' | 'codigo'> = {
      estadoHttp: e.estadoHttp,
      codigo: e.codigo,
    };
    expect(cuerpoError).toEqual({
      estadoHttp: 409,
      codigo: 'SOLUCION_NO_DISPONIBLE',
    });
  });
});
