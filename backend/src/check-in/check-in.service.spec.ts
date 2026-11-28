import { JwtService } from '@nestjs/jwt';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { ErrorApi } from '../common/errores/error-api';
import { CHECKIN_RAPIDO_INTENTOS_POR_MINUTO } from './constantes-check-in';
import { CheckInService } from './check-in.service';
import { IntentosCheckinService } from './intentos-check-in.service';
import { numeroDeEtiqueta } from './dominio/cabina';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { TokenCheckinService } from './token-check-in.service';

const RESERVA = '11111111-1111-4111-8111-111111111111';
const CLIENTE = '22222222-2222-4222-8222-222222222222';
const T1 = '33333333-3333-4333-8333-333333333331';
const T2 = '33333333-3333-4333-8333-333333333332';
const T3 = '33333333-3333-4333-8333-333333333333';
const SALIDA = new Date('2026-11-29T15:30:00.000Z');
const HORA_MS = 3_600_000;
const IP = '10.0.0.1';

interface Opciones {
  estadoReserva?: string;
  fechaPago?: Date | null;
  estadoVuelo?: string;
  /** Horas antes de la salida en las que corre la prueba. */
  horasAntes?: number;
  sillasDisponibles?: number;
  falloEnInsert?: boolean;
  tiquetes?: {
    id: string;
    nombres: string;
    documento: string;
    silla?: number | null;
    hecho?: boolean;
  }[];
}

const usuarioCliente: UsuarioAutenticado = {
  id: CLIENTE,
  tipo: TipoUsuario.CLIENTE,
  estado: EstadoUsuario.ACTIVO,
};

function preparar(opciones: Opciones = {}) {
  const bitacora: string[] = [];
  const hechos: { id: string; silla: number | null }[] = (
    opciones.tiquetes ?? [
      { id: T1, nombres: 'Camila', documento: '1088000001' },
      { id: T2, nombres: 'Laura', documento: '1088000002' },
      { id: T3, nombres: 'Mateo', documento: '1088000003' },
    ]
  ).map((t) => ({ id: t.id, silla: t.silla ?? null }));
  const ahora = new Date(
    SALIDA.getTime() - (opciones.horasAntes ?? 20) * HORA_MS,
  );
  const tiquetes = (
    opciones.tiquetes ?? [
      { id: T1, nombres: 'Camila', documento: '1088000001' },
      { id: T2, nombres: 'Laura', documento: '1088000002' },
      { id: T3, nombres: 'Mateo', documento: '1088000003' },
    ]
  ).map((t) => ({ ...t, silla: t.silla ?? null, hecho: t.hecho ?? false }));

  const query = jest.fn((sql: string, parametros?: unknown[]) => {
    const texto = sql.replace(/\s+/g, ' ');
    if (texto.includes('SELECT now() AS ahora')) {
      return Promise.resolve([{ ahora }]);
    }
    if (texto.includes('SELECT id_reserva FROM reserva WHERE codigo_reserva')) {
      return Promise.resolve(
        parametros?.[0] === 'R000123' ? [{ id_reserva: RESERVA }] : [],
      );
    }
    if (texto.includes('SELECT codigo_vuelo FROM reserva')) {
      bitacora.push('LEE_VUELO');
      return Promise.resolve([{ codigo_vuelo: 1032 }]);
    }
    if (texto.includes('FROM reserva WHERE id_reserva = $1 FOR UPDATE')) {
      bitacora.push('RESERVA_FOR_UPDATE');
      return Promise.resolve([{ id_reserva: RESERVA }]);
    }
    if (texto.includes('FROM reserva r JOIN vuelo v')) {
      return Promise.resolve([
        {
          id_reserva: RESERVA,
          codigo_reserva: 'R000123',
          estado: opciones.estadoReserva ?? 'PAGADA',
          id_cliente: CLIENTE,
          fecha_pago:
            opciones.fechaPago === undefined
              ? new Date('2026-11-20T10:00:00Z')
              : opciones.fechaPago,
          codigo_vuelo: 1032,
          estado_vuelo: opciones.estadoVuelo ?? 'PROGRAMADO',
          tipo: 'NACIONAL',
          salida: SALIDA,
          llegada: new Date(SALIDA.getTime() + HORA_MS),
          duracion_minutos: 60,
          origen: 'Pereira',
          zona_origen: 'America/Bogota',
          destino: 'Bogotá',
          zona_destino: 'America/Bogota',
        },
      ]);
    }
    if (texto.includes('FROM tiquete t JOIN viajero vj')) {
      return Promise.resolve(
        tiquetes.map((t) => {
          const asignada = hechos.find((h) => h.id === t.id)?.silla ?? null;
          return {
            id_tiquete: t.id,
            id_viajero: `v-${t.id}`,
            nombres: t.nombres,
            apellidos: 'Gómez',
            documento: t.documento,
            clase: 'ECONOMICA',
            id_silla: asignada === null ? null : `s-${asignada}`,
            numero_silla: asignada,
            cambio_silla_usado: false,
            hecho: t.hecho,
          };
        }),
      );
    }
    if (texto.includes('FOR UPDATE SKIP LOCKED')) {
      bitacora.push('SILLAS_SKIP_LOCKED');
      const cuantas = Math.min(
        Number(parametros?.[2]),
        opciones.sillasDisponibles ?? 100,
      );
      return Promise.resolve(
        Array.from({ length: cuantas }, (_, i) => ({ id_silla: `libre-${i}` })),
      );
    }
    if (texto.startsWith('UPDATE silla')) {
      bitacora.push('UPDATE_SILLA');
      return Promise.resolve([]);
    }
    if (texto.startsWith('UPDATE tiquete')) {
      bitacora.push('UPDATE_TIQUETE');
      const ids = parametros?.[0] as string[];
      ids.forEach((id, i) => {
        const h = hechos.find((x) => x.id === id);
        if (h) {
          h.silla = 100 + i;
        }
      });
      return Promise.resolve([]);
    }
    if (texto.startsWith('INSERT INTO checkin')) {
      if (opciones.falloEnInsert) {
        return Promise.reject(new Error('fallo de la base'));
      }
      bitacora.push('INSERT_CHECKIN');
      const t = tiquetes.find((x) => x.id === parametros?.[0]);
      if (t) {
        t.hecho = true;
      }
      return Promise.resolve([]);
    }
    if (texto.includes('SELECT dni, correo FROM usuario')) {
      return Promise.resolve([
        { dni: '1088000001', correo: 'camila@correo.co' },
      ]);
    }
    return Promise.resolve([]);
  });

  const manager = { query };
  const dataSource = {
    manager,
    transaction: jest.fn(
      async (cb: (m: typeof manager) => Promise<unknown>): Promise<unknown> => {
        try {
          const r = await cb(manager);
          bitacora.push('COMMIT');
          return r;
        } catch (e) {
          bitacora.push('ROLLBACK');
          throw e;
        }
      },
    ),
  };
  const disponibilidad = {
    bloquearVueloCompartido: jest.fn(() => {
      bitacora.push('VUELO_FOR_SHARE');
      return Promise.resolve({});
    }),
  };
  const jwt = new JwtService({ secret: 'secreto-unitario' });
  const tokens = new TokenCheckinService(jwt);
  const intentos = new IntentosCheckinService();
  const pasabordo = {
    datosPasabordo: jest.fn(),
    generarPdf: jest.fn(),
  };
  const correos = {
    enviarPasabordos: jest.fn((ids: string[]) => {
      bitacora.push(`CORREOS:${ids.length}`);
    }),
  };
  const servicio = new CheckInService(
    dataSource as never,
    disponibilidad as never,
    tokens,
    intentos,
    pasabordo as never,
    correos as never,
  );
  return {
    servicio,
    bitacora,
    dataSource,
    tokens,
    intentos,
    correos,
    query,
    pasabordo,
  };
}

const bloque = (id: string, documento: string, correo = 'x@correo.co') => ({
  idTiquete: id,
  documento,
  correo,
});

const fallo = async (promesa: Promise<unknown>): Promise<ErrorApi> => {
  const e = await promesa.then(
    () => null,
    (error: unknown) => error,
  );
  expect(e).toBeInstanceOf(ErrorApi);
  return e as ErrorApi;
};

describe('CheckInService.buscarRapido (CK3)', () => {
  it('devuelve el resumen con un token RAPIDO y sin documentos ni correos', async () => {
    const { servicio, tokens } = preparar();
    const r = await servicio.buscarRapido(IP, {
      codigoReserva: 'R000123',
      documento: '1088000002',
    });
    expect(r).toMatchObject({
      modalidad: 'RAPIDO',
      estado: 'DISPONIBLE',
      reserva: { codigo: 'R000123', clase: 'ECONOMICA' },
      vuelo: { codigo: 1032, origen: 'Pereira', destino: 'Bogotá' },
      autocompletar: null,
    });
    expect(r.viajeros.map((v) => v.nombre)).toEqual([
      'Camila Gómez',
      'Laura Gómez',
      'Mateo Gómez',
    ]);
    expect(r.viajeros.every((v) => v.estado === 'ELEGIBLE')).toBe(true);
    const texto = JSON.stringify(r);
    for (const documento of ['1088000001', '1088000002', '1088000003']) {
      expect(texto).not.toContain(documento);
    }
    await expect(tokens.verificar(r.token)).resolves.toEqual({
      res: RESERVA,
      mod: 'RAPIDO',
    });
  });

  it('el código inexistente y el documento ajeno dan el mismo error y cuentan un fallo cada uno', async () => {
    const { servicio, intentos } = preparar();
    const a = await fallo(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R999999',
        documento: '1088000002',
      }),
    );
    const b = await fallo(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R000123',
        documento: '999999999',
      }),
    );
    for (const e of [a, b]) {
      expect(e).toMatchObject({
        estadoHttp: 404,
        codigo: 'RESERVA_NO_COINCIDE',
        message: 'El código o el documento no coinciden con una reserva',
      });
    }
    const probar = jest.spyOn(intentos, 'registrarFallo');
    await fallo(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R999999',
        documento: '1088000002',
      }),
    );
    expect(probar).toHaveBeenCalledWith(IP);
  });

  it('el documento se compara sin mayúsculas, tildes ni espacios', async () => {
    const { servicio } = preparar({
      tiquetes: [{ id: T1, nombres: 'Ana', documento: 'ÁB-123 45' }],
    });
    await expect(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R000123',
        documento: 'ab12345',
      }),
    ).resolves.toMatchObject({ modalidad: 'RAPIDO' });
  });

  it('una reserva sin pagar es 409 RESERVA_SIN_PAGAR y no cuenta como fallo', async () => {
    const { servicio, intentos } = preparar({
      estadoReserva: 'RESERVADA',
      fechaPago: null,
    });
    const probar = jest.spyOn(intentos, 'registrarFallo');
    const e = await fallo(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R000123',
        documento: '1088000002',
      }),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'RESERVA_SIN_PAGAR',
      message: 'Esta reserva aún no está pagada',
    });
    expect(probar).not.toHaveBeenCalled();
  });

  it('una reserva cancelada sin pagar dice que fue cancelada', async () => {
    const { servicio } = preparar({
      estadoReserva: 'CANCELADA',
      fechaPago: null,
    });
    const e = await fallo(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R000123',
        documento: '1088000002',
      }),
    );
    expect(e).toMatchObject({
      codigo: 'RESERVA_SIN_PAGAR',
      message: 'Esta reserva fue cancelada',
    });
  });

  it.each([
    ['más de 24 h antes', 30, 'NO_HABILITADO'],
    ['dentro de la ventana', 20, 'DISPONIBLE'],
    ['menos de 1 h antes', 0.5, 'CERRADO'],
  ])('%s el estado es %s (200 con el resumen)', async (_n, horas, estado) => {
    const { servicio } = preparar({ horasAntes: horas });
    const r = await servicio.buscarRapido(IP, {
      codigoReserva: 'R000123',
      documento: '1088000002',
    });
    expect(r.estado).toBe(estado);
    expect(r.apertura.hora).toBe('10:30');
    expect(r.cierre.hora).toBe('09:30');
  });

  it('con el límite alcanzado responde 429 sin tocar la base', async () => {
    const { servicio, intentos, query } = preparar();
    for (let i = 0; i < CHECKIN_RAPIDO_INTENTOS_POR_MINUTO; i++) {
      intentos.registrarFallo(IP);
    }
    const e = await fallo(
      servicio.buscarRapido(IP, {
        codigoReserva: 'R000123',
        documento: '1088000002',
      }),
    );
    expect(e).toMatchObject({
      estadoHttp: 429,
      codigo: 'DEMASIADAS_SOLICITUDES',
      message:
        'Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.',
    });
    expect(query).not.toHaveBeenCalled();
  });
});

describe('CheckInService.abrirIdentificado (CK5, RV7)', () => {
  it('trae el bloque del cliente para autocompletar y un token IDENTIFICADO', async () => {
    const { servicio, tokens } = preparar();
    const r = await servicio.abrirIdentificado(CLIENTE, RESERVA);
    expect(r.modalidad).toBe('IDENTIFICADO');
    expect(r.autocompletar).toEqual({
      idTiquete: T1,
      documento: '1088000001',
      correo: 'camila@correo.co',
    });
    await expect(tokens.verificar(r.token)).resolves.toEqual({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
  });

  it('una compra ajena responde 404', async () => {
    const { servicio } = preparar();
    const e = await fallo(
      servicio.abrirIdentificado(
        '99999999-9999-4999-8999-999999999999',
        RESERVA,
      ),
    );
    expect(e).toMatchObject({ estadoHttp: 404, codigo: 'NO_ENCONTRADO' });
  });

  it('una reserva sin pagar del cliente no es una compra: 404', async () => {
    const { servicio } = preparar({
      estadoReserva: 'RESERVADA',
      fechaPago: null,
    });
    const e = await fallo(servicio.abrirIdentificado(CLIENTE, RESERVA));
    expect(e.estadoHttp).toBe(404);
  });
});

describe('CheckInService.iniciar (CK1, CK6, CK13, SL4)', () => {
  const rapido = async (p: ReturnType<typeof preparar>) =>
    p.tokens.emitir({ res: RESERVA, mod: 'RAPIDO' });

  it('bloquea en el orden de BD-6: vuelo compartido, reserva y después las sillas', async () => {
    const p = preparar();
    await p.servicio.iniciar(IP, await rapido(p), undefined, {
      bloques: [bloque(T1, '1088000001'), bloque(T2, '1088000002')],
    });
    const orden = p.bitacora.filter((s) =>
      [
        'VUELO_FOR_SHARE',
        'RESERVA_FOR_UPDATE',
        'SILLAS_SKIP_LOCKED',
        'COMMIT',
      ].includes(s),
    );
    expect(orden).toEqual([
      'VUELO_FOR_SHARE',
      'RESERVA_FOR_UPDATE',
      'SILLAS_SKIP_LOCKED',
      'COMMIT',
    ]);
    // La reserva no se bloquea antes de leer su vuelo sin bloquear.
    expect(p.bitacora[0]).toBe('LEE_VUELO');
  });

  it('asigna la silla a cada marcado sin silla y devuelve un token con los tiquetes y sus correos', async () => {
    const p = preparar();
    const r = await p.servicio.iniciar(IP, await rapido(p), undefined, {
      bloques: [
        bloque(T1, '1088000001', 'camila@correo.co'),
        bloque(T2, '1088 000 002', 'laura@correo.co'),
      ],
    });
    expect(r.viajeros.map((v) => [v.nombre, v.silla !== null])).toEqual([
      ['Camila Gómez', true],
      ['Laura Gómez', true],
      ['Mateo Gómez', false],
    ]);
    await expect(p.tokens.verificar(r.token)).resolves.toEqual({
      res: RESERVA,
      mod: 'RAPIDO',
      tiq: [
        { id: T1, correo: 'camila@correo.co' },
        { id: T2, correo: 'laura@correo.co' },
      ],
    });
  });

  it('quien ya tiene silla la conserva: no pide otra', async () => {
    const p = preparar({
      tiquetes: [
        { id: T1, nombres: 'Camila', documento: '1088000001', silla: 64 },
      ],
    });
    await p.servicio.iniciar(IP, await rapido(p), undefined, {
      bloques: [bloque(T1, '1088000001')],
    });
    expect(p.bitacora).not.toContain('SILLAS_SKIP_LOCKED');
    expect(p.bitacora).not.toContain('UPDATE_SILLA');
  });

  it('un documento que no coincide corta todo (atómico), sin sillas, y en el rápido cuenta un solo fallo', async () => {
    const p = preparar();
    const contar = jest.spyOn(p.intentos, 'registrarFallo');
    const e = await fallo(
      p.servicio.iniciar(IP, await rapido(p), undefined, {
        bloques: [
          bloque(T1, '1088000001'),
          bloque(T2, '1088000009'),
          bloque(T3, '0000000'),
        ],
      }),
    );
    expect(e).toMatchObject({
      estadoHttp: 400,
      codigo: 'DATOS_NO_COINCIDEN',
      message: 'Los datos de Laura Gómez no coinciden con los de la reserva',
      errores: [
        {
          campo: 'bloques.1',
          mensaje:
            'Los datos de Laura Gómez no coinciden con los de la reserva',
        },
      ],
    });
    expect(p.bitacora).not.toContain('SILLAS_SKIP_LOCKED');
    expect(p.bitacora).not.toContain('UPDATE_TIQUETE');
    expect(p.bitacora).toContain('ROLLBACK');
    expect(contar).toHaveBeenCalledTimes(1);
  });

  it('en el identificado un documento que no coincide no cuenta como fallo', async () => {
    const p = preparar();
    const contar = jest.spyOn(p.intentos, 'registrarFallo');
    const token = await p.tokens.emitir({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
    const e = await fallo(
      p.servicio.iniciar(IP, token, usuarioCliente, {
        bloques: [bloque(T1, '5555555')],
      }),
    );
    expect(e.codigo).toBe('DATOS_NO_COINCIDEN');
    expect(contar).not.toHaveBeenCalled();
  });

  it('el rápido con la IP bloqueada responde 429 antes de abrir la transacción', async () => {
    const p = preparar();
    for (let i = 0; i < CHECKIN_RAPIDO_INTENTOS_POR_MINUTO; i++) {
      p.intentos.registrarFallo(IP);
    }
    const e = await fallo(
      p.servicio.iniciar(IP, await rapido(p), undefined, {
        bloques: [bloque(T1, '1088000001')],
      }),
    );
    expect(e.estadoHttp).toBe(429);
    expect(p.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('un viajero que ya hizo el check-in responde 409 CHECKIN_NO_DISPONIBLE con su nombre', async () => {
    const p = preparar({
      tiquetes: [
        {
          id: T1,
          nombres: 'Camila',
          documento: '1088000001',
          silla: 64,
          hecho: true,
        },
        { id: T2, nombres: 'Laura', documento: '1088000002' },
      ],
    });
    const e = await fallo(
      p.servicio.iniciar(IP, await rapido(p), undefined, {
        bloques: [bloque(T2, '1088000002'), bloque(T1, '1088000001')],
      }),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'CHECKIN_NO_DISPONIBLE',
      message: 'Camila Gómez ya hizo el check-in.',
      errores: [{ campo: 'bloques.1' }],
    });
    expect(p.bitacora).toContain('ROLLBACK');
  });

  it('un tiquete que no es de la reserva es DATOS_NO_COINCIDEN', async () => {
    const p = preparar();
    const e = await fallo(
      p.servicio.iniciar(IP, await rapido(p), undefined, {
        bloques: [bloque('44444444-4444-4444-8444-444444444444', '1088000001')],
      }),
    );
    expect(e.codigo).toBe('DATOS_NO_COINCIDEN');
  });

  it.each([
    [
      'más de 24 h antes',
      { horasAntes: 30 },
      'El check-in de este vuelo abre el 28/11/2026 a las 10:30, hora de Pereira (UTC-5).',
    ],
    [
      'con la ventana cerrada',
      { horasAntes: 0.5 },
      'El check-in de este vuelo cerró el 29/11/2026 a las 09:30, hora de Pereira (UTC-5).',
    ],
    [
      'con el vuelo cancelado',
      { estadoVuelo: 'CANCELADO' },
      'Este vuelo fue cancelado.',
    ],
    [
      'con la compra cancelada',
      { estadoReserva: 'CANCELADA' },
      'Esta compra fue cancelada.',
    ],
  ])(
    '%s responde 409 CHECKIN_NO_DISPONIBLE con el motivo, sin asignar sillas',
    async (_n, opciones, mensaje) => {
      const p = preparar(opciones);
      const e = await fallo(
        p.servicio.iniciar(IP, await rapido(p), undefined, {
          bloques: [bloque(T1, '1088000001')],
        }),
      );
      expect(e).toMatchObject({
        estadoHttp: 409,
        codigo: 'CHECKIN_NO_DISPONIBLE',
        message: mensaje,
      });
      expect(p.bitacora).not.toContain('SILLAS_SKIP_LOCKED');
    },
  );

  it('si faltan sillas responde 409 SIN_SILLAS y deshace todo', async () => {
    const p = preparar({ sillasDisponibles: 1 });
    const e = await fallo(
      p.servicio.iniciar(IP, await rapido(p), undefined, {
        bloques: [bloque(T1, '1088000001'), bloque(T2, '1088000002')],
      }),
    );
    expect(e).toMatchObject({ estadoHttp: 409, codigo: 'SIN_SILLAS' });
    expect(p.bitacora).not.toContain('UPDATE_SILLA');
    expect(p.bitacora).toContain('ROLLBACK');
  });

  it('un token ausente o vencido responde 409 CHECKIN_VENCIDO antes de todo', async () => {
    const p = preparar();
    const e = await fallo(
      p.servicio.iniciar(IP, undefined, undefined, {
        bloques: [bloque(T1, '1088000001')],
      }),
    );
    expect(e.codigo).toBe('CHECKIN_VENCIDO');
    expect(p.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('un token IDENTIFICADO sin la sesión del mismo cliente responde 403', async () => {
    const p = preparar();
    const token = await p.tokens.emitir({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
    for (const usuario of [
      undefined,
      { ...usuarioCliente, id: '99999999-9999-4999-8999-999999999999' },
      { ...usuarioCliente, tipo: TipoUsuario.ADMINISTRADOR },
    ]) {
      const e = await fallo(
        p.servicio.iniciar(IP, token, usuario, {
          bloques: [bloque(T1, '1088000001')],
        }),
      );
      expect(e).toMatchObject({ estadoHttp: 403, codigo: 'PROHIBIDO' });
    }
    expect(p.dataSource.transaction).not.toHaveBeenCalled();
  });
});

describe('CheckInService.confirmar (CK6, CK7, CK9)', () => {
  const conTiquetes = (p: ReturnType<typeof preparar>) =>
    p.tokens.emitir({
      res: RESERVA,
      mod: 'RAPIDO',
      tiq: [
        { id: T1, correo: 'camila@correo.co' },
        { id: T2, correo: 'laura@correo.co' },
      ],
    });
  const conSillas = [
    { id: T1, nombres: 'Camila', documento: '1088000001', silla: 64 },
    { id: T2, nombres: 'Laura', documento: '1088000002', silla: 65 },
    { id: T3, nombres: 'Mateo', documento: '1088000003' },
  ];

  it('crea un CHECKIN por tiquete y manda los correos solo después del COMMIT', async () => {
    const p = preparar({ tiquetes: conSillas });
    const r = await p.servicio.confirmar(await conTiquetes(p), undefined);
    expect(p.bitacora.filter((s) => s === 'INSERT_CHECKIN')).toHaveLength(2);
    expect(p.bitacora.indexOf('COMMIT')).toBeLessThan(
      p.bitacora.indexOf('CORREOS:2'),
    );
    expect(p.correos.enviarPasabordos).toHaveBeenCalledWith([T1, T2]);
    expect(r.viajeros.map((v) => [v.nombre, v.estado])).toEqual([
      ['Camila Gómez', 'HECHO'],
      ['Laura Gómez', 'HECHO'],
      ['Mateo Gómez', 'ELEGIBLE'],
    ]);
  });

  it('bloquea en el orden de BD-6 y no toca tarjetas ni pide sillas', async () => {
    const p = preparar({ tiquetes: conSillas });
    await p.servicio.confirmar(await conTiquetes(p), undefined);
    const orden = p.bitacora.filter((s) =>
      ['VUELO_FOR_SHARE', 'RESERVA_FOR_UPDATE', 'INSERT_CHECKIN'].includes(s),
    );
    expect(orden[0]).toBe('VUELO_FOR_SHARE');
    expect(orden[1]).toBe('RESERVA_FOR_UPDATE');
    expect(p.bitacora).not.toContain('SILLAS_SKIP_LOCKED');
  });

  it('el INSERT lleva la modalidad, el id_cliente solo en el identificado y el correo del token', async () => {
    const rapido = preparar({ tiquetes: conSillas });
    await rapido.servicio.confirmar(await conTiquetes(rapido), undefined);
    const inserts = rapido.query.mock.calls.filter(([sql]) =>
      String(sql).includes('INSERT INTO checkin'),
    ) as [string, unknown[]][];
    expect(inserts[0][1].slice(0, 3)).toEqual([T1, null, 'RAPIDO']);
    expect(inserts[0][1][4]).toBe('camila@correo.co');
    expect(String(inserts[0][1][3])).toHaveLength(32);

    const ident = preparar({ tiquetes: conSillas });
    const token = await ident.tokens.emitir({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
      tiq: [{ id: T1, correo: 'camila@correo.co' }],
    });
    await ident.servicio.confirmar(token, usuarioCliente);
    const insertsI = ident.query.mock.calls.filter(([sql]) =>
      String(sql).includes('INSERT INTO checkin'),
    ) as [string, unknown[]][];
    expect(insertsI[0][1].slice(0, 3)).toEqual([T1, CLIENTE, 'IDENTIFICADO']);
  });

  it('con la ventana cerrada entre los pasos no crea nada y dice que las sillas siguen asignadas', async () => {
    const p = preparar({ tiquetes: conSillas, horasAntes: 0.5 });
    const e = await fallo(
      p.servicio.confirmar(await conTiquetes(p), undefined),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'CHECKIN_NO_DISPONIBLE',
    });
    expect(e.message).toContain(
      'El check-in de este vuelo cerró entre un paso y el otro (29/11/2026 a las 09:30, hora de Pereira, UTC-5).',
    );
    expect(e.message).toContain('tus sillas siguen asignadas');
    expect(p.bitacora).not.toContain('INSERT_CHECKIN');
    expect(p.correos.enviarPasabordos).not.toHaveBeenCalled();
  });

  it('con la compra cancelada entre los pasos no crea nada ni manda correos', async () => {
    const p = preparar({ tiquetes: conSillas, estadoReserva: 'CANCELADA' });
    const e = await fallo(
      p.servicio.confirmar(await conTiquetes(p), undefined),
    );
    expect(e).toMatchObject({
      codigo: 'CHECKIN_NO_DISPONIBLE',
      message: 'Esta compra fue cancelada.',
    });
    expect(p.correos.enviarPasabordos).not.toHaveBeenCalled();
  });

  it('una segunda confirmación responde que ya hizo el check-in', async () => {
    const p = preparar({
      tiquetes: [{ ...conSillas[0], hecho: true }, conSillas[1], conSillas[2]],
    });
    const e = await fallo(
      p.servicio.confirmar(await conTiquetes(p), undefined),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'CHECKIN_NO_DISPONIBLE',
      message: 'Camila Gómez ya hizo el check-in.',
    });
    expect(p.bitacora).not.toContain('INSERT_CHECKIN');
  });

  it('un tiquete sin silla pide iniciar otra vez, sin confirmar ninguno', async () => {
    const p = preparar({
      tiquetes: [conSillas[0], { ...conSillas[1], silla: null }, conSillas[2]],
    });
    const e = await fallo(
      p.servicio.confirmar(await conTiquetes(p), undefined),
    );
    expect(e.codigo).toBe('CHECKIN_NO_DISPONIBLE');
    expect(e.message).toContain('Inicia el check-in otra vez');
    expect(p.bitacora).not.toContain('INSERT_CHECKIN');
  });

  it('un token sin tiquetes verificados pide iniciar otra vez', async () => {
    const p = preparar({ tiquetes: conSillas });
    const token = await p.tokens.emitir({ res: RESERVA, mod: 'RAPIDO' });
    const e = await fallo(p.servicio.confirmar(token, undefined));
    expect(e.codigo).toBe('CHECKIN_NO_DISPONIBLE');
    expect(p.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('si la base falla a mitad, no se manda ningún correo (todo o nada)', async () => {
    const p = preparar({ tiquetes: conSillas, falloEnInsert: true });
    await expect(
      p.servicio.confirmar(await conTiquetes(p), undefined),
    ).rejects.toThrow('fallo de la base');
    expect(p.bitacora).toContain('ROLLBACK');
    expect(p.correos.enviarPasabordos).not.toHaveBeenCalled();
  });

  it('un token IDENTIFICADO sin la sesión del cliente responde 403', async () => {
    const p = preparar({ tiquetes: conSillas });
    const token = await p.tokens.emitir({
      res: RESERVA,
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
      tiq: [{ id: T1, correo: 'camila@correo.co' }],
    });
    const e = await fallo(p.servicio.confirmar(token, undefined));
    expect(e.estadoHttp).toBe(403);
  });
});

describe('CheckInService: descargas del pasabordo', () => {
  it('con el token busca el tiquete solo dentro de la reserva del token', async () => {
    const p = preparar();
    p.pasabordo.datosPasabordo.mockResolvedValue({
      codigoReserva: 'R000123',
      silla: '14C',
    });
    p.pasabordo.generarPdf.mockResolvedValue(Buffer.from('%PDF-'));
    const token = await p.tokens.emitir({ res: RESERVA, mod: 'RAPIDO' });
    const d = await p.servicio.descargarConToken(token, undefined, T2);
    expect(d.nombre).toBe('pasabordo-R000123-14C.pdf');
    expect(p.pasabordo.datosPasabordo).toHaveBeenCalledWith(T2, {
      idReserva: RESERVA,
    });
  });

  it('sin check-in confirmado responde 404', async () => {
    const p = preparar();
    p.pasabordo.datosPasabordo.mockResolvedValue(null);
    const token = await p.tokens.emitir({ res: RESERVA, mod: 'RAPIDO' });
    const e = await fallo(p.servicio.descargarConToken(token, undefined, T2));
    expect(e).toMatchObject({ estadoHttp: 404, codigo: 'NO_ENCONTRADO' });
  });

  it('el comprador filtra por su compra y su cuenta', async () => {
    const p = preparar();
    p.pasabordo.datosPasabordo.mockResolvedValue(null);
    await fallo(p.servicio.descargarDelComprador(CLIENTE, RESERVA, T1));
    expect(p.pasabordo.datosPasabordo).toHaveBeenCalledWith(T1, {
      idReserva: RESERVA,
      idCliente: CLIENTE,
    });
  });
});

describe('numeroDeEtiqueta con el vuelo del check-in', () => {
  it('14C es la silla 64 de un vuelo nacional (la usan las fixtures de estas pruebas)', () => {
    expect(numeroDeEtiqueta(TipoVuelo.NACIONAL, '14C')).toBe(64);
  });
});
