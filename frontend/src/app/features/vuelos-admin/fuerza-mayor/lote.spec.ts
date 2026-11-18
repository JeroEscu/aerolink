import {
  PantallaFuerzaMayor,
  ReservaFuerzaMayor,
  TiqueteFuerzaMayor,
} from '../../../core/modelos/fuerza-mayor';
import { CASOS_LOTE } from './lote.casos';
import {
  aplicarPorClase,
  asignar,
  calcularFaltas,
  DatosLote,
  erroresEnVivo,
  opcionesDeVuelo,
  puntosDe,
  resolucionesDe,
  resumirLote,
  solucionDeReserva,
  Soluciones,
  sumarDigitos,
  textoFaltan,
  textoRevisa,
  ubicarErroresDelServidor,
  validarLote,
} from './lote';

describe('lote: misma tabla de casos que el backend', () => {
  for (const caso of CASOS_LOTE) {
    it(caso.nombre, () => {
      const datos = caso.datos as unknown as DatosLote;
      const resoluciones = caso.resoluciones as unknown as Parameters<typeof validarLote>[1];
      const { validacion, cupo } = validarLote(datos, resoluciones);
      expect(validacion).toEqual(caso.esperado.validacion);
      expect(cupo).toEqual(caso.esperado.cupo);
      if (caso.esperado.resumen) {
        expect(resumirLote(datos, resoluciones)).toEqual(caso.esperado.resumen);
      }
    });
  }
});

describe('sumarDigitos', () => {
  it('suma cadenas de dígitos sin perder precisión', () => {
    expect(sumarDigitos(['157250', '410000', '9007199254740993'])).toBe('9007199255308243');
    expect(sumarDigitos([])).toBe('0');
  });
});

/* ---------- Datos de la pantalla ---------- */

const hora = { instante: 'x', fecha: '17/11/2026', hora: '18:45', ciudad: 'Bogotá', zona: 'UTC-5' };

function tiquete(
  id: string,
  clase: 'ECONOMICA' | 'PRIMERA',
  viajero: string,
  menor = false,
): TiqueteFuerzaMayor {
  return {
    idTiquete: id,
    clase,
    precioPagado: clase === 'ECONOMICA' ? '157250' : '410000',
    tarjetaUltimos4: '4417',
    viajero: {
      idViajero: viajero,
      nombres: `Nombre ${viajero}`,
      apellidos: 'Apellido',
      menor,
      edad: menor ? 9 : 30,
      claveDocumento: `d-${viajero}`,
    },
  };
}

function reserva(id: string, cliente: string, tiquetes: TiqueteFuerzaMayor[]): ReservaFuerzaMayor {
  return {
    idReserva: id,
    codigoReserva: `R${id}`,
    idCliente: cliente,
    comprador: `Comprador ${cliente}`,
    incluyeMenor: tiquetes.some((t) => t.viajero.menor),
    tiquetes,
  };
}

function pantalla(
  reservas: ReservaFuerzaMayor[],
  candidatos: PantallaFuerzaMayor['candidatos'],
  ocupacion: PantallaFuerzaMayor['ocupacion'] = [],
  documentosActivos: PantallaFuerzaMayor['documentosActivos'] = [],
): PantallaFuerzaMayor {
  return {
    vuelo: {
      codigo: 1005,
      origen: 'Bogotá',
      destino: 'Medellín',
      tipo: 'NACIONAL',
      salida: hora,
      estado: 'PROGRAMADO',
      version: 3,
    },
    conteos: {
      tiquetesPagados: 0,
      economica: 0,
      primera: 0,
      reservasConPagados: reservas.length,
      reservasSinPagar: 0,
    },
    reservas,
    candidatos,
    ocupacion,
    documentosActivos,
  };
}

const candidato = (
  codigo: number,
  accion: 'REPROGRAMAR' | 'REUBICAR',
  eco: number,
  pri: number,
) => ({
  codigo,
  origen: 'Bogotá',
  destino: 'Medellín',
  tipo: 'NACIONAL' as const,
  salida: hora,
  accion,
  cupos: { ECONOMICA: eco, PRIMERA: pri },
});

describe('lote: aplicar por clase (Clarificación 1)', () => {
  const reservas = [
    reserva('a', 'C1', [tiquete('t1', 'ECONOMICA', 'v1'), tiquete('t2', 'PRIMERA', 'v2')]),
    reserva('b', 'C2', [tiquete('t3', 'ECONOMICA', 'v3')]),
  ];
  const datos = pantalla(reservas, [candidato(1020, 'REPROGRAMAR', 10, 0)]);

  it('aplica la solución a todos los tiquetes de la clase y deja los de la otra', () => {
    const r = aplicarPorClase(datos, {}, {}, 'ECONOMICA', {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: 1020,
    });
    expect(Object.keys(r.soluciones).sort()).toEqual(['t1', 't3']);
    expect(r.soluciones['t1']).toEqual({ tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 });
    expect(r.razones).toEqual({});
  });

  it('reemplaza lo elegido antes en esa clase', () => {
    const antes: Soluciones = { t1: { tipo: 'REINTEGRAR', codigoVueloNuevo: null } };
    const r = aplicarPorClase(datos, antes, {}, 'ECONOMICA', {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: 1020,
    });
    expect(r.soluciones['t1'].tipo).toBe('REPROGRAMAR');
  });

  it('RF-20: los tiquetes que pasarían de 5 quedan sin solución con la razón', () => {
    const cliente = reserva(
      'c',
      'C9',
      ['t1', 't2', 't3', 't4', 't5', 't6', 't7'].map((id, i) => tiquete(id, 'ECONOMICA', `w${i}`)),
    );
    const d = pantalla(
      [cliente],
      [candidato(1020, 'REPROGRAMAR', 50, 0)],
      [{ idCliente: 'C9', codigoVuelo: 1020, tiquetesPagados: 1 }],
    );
    const r = aplicarPorClase(d, {}, {}, 'ECONOMICA', {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: 1020,
    });
    // 1 previo + 4 trasladados = 5; los otros 3 no caben.
    expect(Object.keys(r.soluciones)).toEqual(['t1', 't2', 't3', 't4']);
    expect(Object.keys(r.razones)).toEqual(['t5', 't6', 't7']);
    expect(r.razones['t5']).toBe('El comprador ya tendría más de 5 tiquetes en el vuelo 1020.');
  });

  it('J4: el documento con tiquete activo en el vuelo queda sin solución, sea de quien sea', () => {
    const d = pantalla(
      reservas,
      [candidato(1020, 'REPROGRAMAR', 10, 0)],
      [{ idCliente: 'C7', codigoVuelo: 1020, tiquetesPagados: 1 }],
      [{ codigoVuelo: 1020, claves: ['d-v1'] }],
    );
    const r = aplicarPorClase(d, {}, {}, 'ECONOMICA', {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: 1020,
    });
    expect(Object.keys(r.soluciones)).toEqual(['t3']);
    expect(r.razones['t1']).toBe('Este documento ya tiene un tiquete en este vuelo.');
  });

  it('J4: el mismo documento en dos compradores del lote no pasa dos veces al mismo vuelo', () => {
    const mismos = [
      reserva('a', 'C1', [tiquete('t1', 'ECONOMICA', 'p')]),
      reserva('b', 'C2', [
        {
          ...tiquete('t2', 'ECONOMICA', 'q'),
          viajero: { ...tiquete('t2', 'ECONOMICA', 'q').viajero, claveDocumento: 'd-p' },
        },
      ]),
    ];
    const d = pantalla(mismos, [candidato(1020, 'REPROGRAMAR', 10, 0)]);
    const r = aplicarPorClase(d, {}, {}, 'ECONOMICA', {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: 1020,
    });
    expect(Object.keys(r.soluciones)).toEqual(['t1']);
    expect(r.razones['t2']).toBe('Este documento ya tiene un tiquete en este vuelo.');
  });

  it('cuenta lo que el comprador ya lleva al vuelo desde la otra clase', () => {
    const cliente = reserva('c', 'C9', [
      tiquete('t1', 'ECONOMICA', 'w1'),
      tiquete('t2', 'ECONOMICA', 'w2'),
      tiquete('t3', 'PRIMERA', 'w3'),
    ]);
    const d = pantalla(
      [cliente],
      [candidato(1020, 'REPROGRAMAR', 50, 50)],
      [{ idCliente: 'C9', codigoVuelo: 1020, tiquetesPagados: 3 }],
    );
    const base: Soluciones = { t3: { tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 } };
    const r = aplicarPorClase(d, base, {}, 'ECONOMICA', {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: 1020,
    });
    // 3 previos + t3 = 4; solo cabe uno más.
    expect(Object.keys(r.soluciones).sort()).toEqual(['t1', 't3']);
    expect(Object.keys(r.razones)).toEqual(['t2']);
  });

  it('REINTEGRAR no tiene vuelo y se aplica a todos', () => {
    const r = aplicarPorClase(datos, {}, {}, 'PRIMERA', {
      tipo: 'REINTEGRAR',
      codigoVueloNuevo: null,
    });
    expect(r.soluciones['t2'].tipo).toBe('REINTEGRAR');
  });

  it('cambiar un tiquete a mano quita su razón', () => {
    const r = asignar({}, { t1: 'razón' }, ['t1'], { tipo: 'REINTEGRAR', codigoVueloNuevo: null });
    expect(r.razones).toEqual({});
    expect(r.soluciones['t1'].tipo).toBe('REINTEGRAR');
  });
});

describe('lote: opciones de vuelo nuevo', () => {
  const r = reserva('a', 'C1', [tiquete('t1', 'PRIMERA', 'v1')]);
  const datos = pantalla(
    [r],
    [
      candidato(1009, 'REUBICAR', 38, 38),
      candidato(1015, 'REUBICAR', 5, 0),
      candidato(1020, 'REPROGRAMAR', 5, 5),
    ],
    [{ idCliente: 'C1', codigoVuelo: 1009, tiquetesPagados: 1 }],
    [{ codigoVuelo: 1009, claves: ['d-v1'] }],
  );

  it('solo ofrece los de la acción elegida y marca sin cupo el de la clase vacía', () => {
    const op = opcionesDeVuelo(datos, 'REUBICAR', r.tiquetes, null);
    expect(op.map((o) => o.candidato.codigo)).toEqual([1009, 1015]);
    expect(op[0].detalle).toBe('38 libres en primera');
    expect(op[1].sinCupo).toBe(true);
    expect(op[1].detalle).toBe('Sin cupos en primera');
  });

  it('J4: oculta el vuelo donde ya viaja ese documento, salvo el ya elegido', () => {
    expect(
      opcionesDeVuelo(datos, 'REUBICAR', r.tiquetes, r).map((o) => o.candidato.codigo),
    ).toEqual([1015]);
    expect(
      opcionesDeVuelo(datos, 'REUBICAR', r.tiquetes, r, 1009).map((o) => o.candidato.codigo),
    ).toEqual([1009, 1015]);
  });
});

describe('lote: faltas y errores en vivo', () => {
  const reservas = [
    reserva('a', 'C1', [tiquete('t1', 'ECONOMICA', 'v1')]),
    reserva('b', 'C2', [tiquete('t2', 'PRIMERA', 'v2'), tiquete('t3', 'ECONOMICA', 'v3', true)]),
    reserva('c', 'C3', [tiquete('t4', 'ECONOMICA', 'v4'), tiquete('t5', 'ECONOMICA', 'v5')]),
  ];
  const datos = pantalla(reservas, [
    candidato(1019, 'REPROGRAMAR', 2, 12),
    candidato(1001, 'REUBICAR', 5, 5),
  ]);
  const repro = { tipo: 'REPROGRAMAR' as const, codigoVueloNuevo: 1019 };
  const reint = { tipo: 'REINTEGRAR' as const, codigoVueloNuevo: null };

  it('estado inicial: faltan todos los tiquetes y el motivo, sin errores', () => {
    const f = calcularFaltas(reservas, {}, '');
    expect(f).toEqual({ tiquetes: 5, motivo: true });
    expect(textoFaltan(f)).toBe('Faltan: 5 tiquetes sin solución, el motivo.');
    expect(erroresEnVivo(datos, {}, {}, '')).toEqual([]);
  });

  it('singular y solo motivo', () => {
    expect(textoFaltan({ tiquetes: 1, motivo: false })).toBe('Faltan: 1 tiquete sin solución.');
    expect(textoFaltan({ tiquetes: 0, motivo: true })).toBe('Faltan: el motivo.');
    expect(textoFaltan({ tiquetes: 0, motivo: false })).toBeNull();
  });

  it('un tiquete con vuelo por elegir sigue faltando', () => {
    const f = calcularFaltas(
      reservas,
      { t1: { tipo: 'REPROGRAMAR', codigoVueloNuevo: null } },
      'Motivo válido',
    );
    expect(f.tiquetes).toBe(5);
    expect(f.motivo).toBe(false);
  });

  it('el motivo se recorta antes de contar', () => {
    expect(calcularFaltas(reservas, {}, '   corto   ').motivo).toBe(true);
    expect(calcularFaltas(reservas, {}, '  Cierre del aeropuerto  ').motivo).toBe(false);
  });

  it('B1.6: motivo corto, cupo insuficiente, menor sin unificar y un tiquete sin solución', () => {
    const soluciones: Soluciones = {
      t1: repro,
      t3: repro, // 3 económicas a un vuelo con 2 cupos
      t2: reint, // menor con soluciones distintas
      t4: repro,
      // t5 queda sin solución en una clase a la que ya se aplicó una solución
    };
    // Sin clase aplicada, el tiquete sin solución solo cuenta en «Faltan», no como error.
    expect(
      puntosDe(erroresEnVivo(datos, soluciones, {}, 'Clima')).map((p) => p.punto),
    ).not.toContain('tiquete:t5');
    const errores = erroresEnVivo(datos, soluciones, {}, 'Clima', ['ECONOMICA']);
    const puntos = puntosDe(errores);
    expect(puntos.map((p) => p.punto)).toEqual(['motivo', 'vuelo:1019', 'reserva:b', 'tiquete:t5']);
    expect(errores.find((e) => e.punto === 'motivo')?.mensaje).toBe(
      'El motivo debe tener entre 10 y 300 caracteres (ahora tiene 5).',
    );
    expect(errores.find((e) => e.punto === 'vuelo:1019')?.mensaje).toBe(
      'El vuelo 1019 tiene 2 cupos libres en económica y el lote le asigna 3. Quita al menos 1 tiquete o elige otro vuelo.',
    );
    expect(textoRevisa(puntos)).toBe('Revisa los 4 puntos marcados antes de confirmar');
    expect(puntos.map((p) => p.etiqueta)).toEqual([
      'el motivo',
      'el vuelo 1019 sin cupos suficientes',
      'la reserva Rb',
      'el tiquete de Nombre v5 Apellido sin solución',
    ]);
  });

  it('dos clases del mismo vuelo sin cupo cuentan como un solo punto', () => {
    const d = pantalla(reservas, [candidato(1019, 'REPROGRAMAR', 1, 0)]);
    const errores = erroresEnVivo(
      d,
      { t1: repro, t3: repro, t2: repro, t4: reint, t5: reint },
      {},
      'Motivo válido',
    );
    expect(errores.filter((e) => e.campo.startsWith('vuelo:'))).toHaveLength(2);
    expect(puntosDe(errores).filter((p) => p.punto === 'vuelo:1019')).toHaveLength(1);
  });

  it('la razón de la acción por clase se muestra como error del tiquete', () => {
    const errores = erroresEnVivo(datos, {}, { t1: 'Razón RF-20' }, '');
    expect(errores).toHaveLength(1);
    expect(errores[0].mensaje).toBe('Razón RF-20');
    expect(errores[0].punto).toBe('tiquete:t1');
  });

  it('sin errores con un lote completo y válido', () => {
    const soluciones: Soluciones = { t1: reint, t2: reint, t3: reint, t4: reint, t5: reint };
    expect(erroresEnVivo(datos, soluciones, {}, 'Motivo válido')).toEqual([]);
    expect(textoRevisa([])).toBeNull();
  });

  it('resolucionesDe envía solo las completas y sin vuelo en REINTEGRAR', () => {
    expect(
      resolucionesDe(reservas, {
        t1: repro,
        t2: reint,
        t3: { tipo: 'REUBICAR', codigoVueloNuevo: null },
      }),
    ).toEqual([
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1019 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
    ]);
  });
});

describe('lote: solución de una reserva con un menor', () => {
  const r = reserva('b', 'C2', [
    tiquete('t2', 'PRIMERA', 'v2'),
    tiquete('t3', 'ECONOMICA', 'v3', true),
  ]);
  const a = { tipo: 'REUBICAR' as const, codigoVueloNuevo: 1001 };
  const b = { tipo: 'REINTEGRAR' as const, codigoVueloNuevo: null };

  it('unificada, distintas o sin elegir', () => {
    expect(solucionDeReserva(r, { t2: a, t3: a })).toEqual({ estado: 'UNIFICADA', solucion: a });
    expect(solucionDeReserva(r, { t2: a, t3: b })).toEqual({ estado: 'DISTINTAS' });
    expect(solucionDeReserva(r, { t3: a })).toEqual({ estado: 'SIN_ELEGIR' });
    expect(solucionDeReserva(r, {})).toEqual({ estado: 'SIN_ELEGIR' });
  });
});

describe('lote: errores del servidor ubicados en la pantalla', () => {
  const reservas = [
    reserva('a', 'C1', [tiquete('t1', 'ECONOMICA', 'v1'), tiquete('t2', 'ECONOMICA', 'v2')]),
  ];
  const datos = pantalla(reservas, [candidato(1019, 'REPROGRAMAR', 2, 2)]);

  it('entiende los campos de forma, de regla, de reserva y de vuelo', () => {
    const { errores, sinUbicar } = ubicarErroresDelServidor(
      datos,
      ['t2', 't1'],
      [
        {
          campo: 'resoluciones.0.tipo',
          mensaje: 'Elige una solución: reprogramar, reubicar o reintegrar.',
        },
        { campo: 'resoluciones[1]', mensaje: 'Elige el vuelo nuevo.' },
        { campo: 'reserva:a', mensaje: 'Menor.' },
        { campo: 'vuelo:1019:ECONOMICA', mensaje: 'Sin cupo.' },
        { campo: 'motivo', mensaje: 'Motivo.' },
        { campo: 'version', mensaje: 'Versión.' },
      ],
    );
    expect(errores.map((e) => e.punto)).toEqual([
      'tiquete:t2',
      'tiquete:t1',
      'reserva:a',
      'vuelo:1019',
      'motivo',
    ]);
    expect(sinUbicar).toEqual(['Versión.']);
  });
});
