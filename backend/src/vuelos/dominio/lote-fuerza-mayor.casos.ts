/**
 * TABLA DE CASOS de las reglas del lote de fuerza mayor (HU-12; RF-20, RF-26 con J4).
 *
 * Es datos puros (sin imports, solo cadenas y números) para que el frontend la
 * copie tal cual a `features/vuelos-admin/fuerza-mayor/lote.casos.ts` y su
 * `lote.spec.ts` compruebe la misma salida que `lote-fuerza-mayor.spec.ts`.
 * La entrada tiene la forma de `GET /api/admin/vuelos/:codigo/fuerza-mayor`
 * (solo los campos que usan las reglas) más las resoluciones del `POST`.
 * `esperado.validacion` y `esperado.cupo` son los `{ campo, mensaje }` exactos,
 * en orden. Si cambia una regla o un mensaje, se cambia aquí y en las dos copias.
 */

export interface CasoLote {
  nombre: string;
  datos: {
    reservas: {
      idReserva: string;
      codigoReserva: string;
      idCliente: string;
      tiquetes: {
        idTiquete: string;
        clase: string;
        precioPagado: string;
        viajero: { idViajero: string; menor: boolean; claveDocumento: string };
      }[];
    }[];
    candidatos: {
      codigo: number;
      accion: string;
      cupos: { ECONOMICA: number; PRIMERA: number };
    }[];
    ocupacion: {
      idCliente: string;
      codigoVuelo: number;
      tiquetesPagados: number;
    }[];
    documentosActivos: { codigoVuelo: number; claves: string[] }[];
  };
  resoluciones: {
    idTiquete: string;
    tipo: string;
    codigoVueloNuevo?: number;
  }[];
  esperado: {
    validacion: { campo: string; mensaje: string }[];
    cupo: { campo: string; mensaje: string }[];
    /**
     * Resumen del lote (`resumirLote`), solo en los casos en los que importa.
     * Cuenta como resuelto el tiquete con solución válida y reserva sin conflicto.
     */
    resumen?: {
      total: number;
      resueltos: number;
      pendientes: number;
      reservasPorCorregir: string[];
      reprogramados: number;
      reubicados: number;
      reintegrados: number;
      totalReintegrado: string;
      cuposUsados: { codigo: number; ECONOMICA: number; PRIMERA: number }[];
      reservasNuevas: number;
    };
  };
}

/**
 * Reserva R1 (cliente C1): t1 económica de v1 (100000) y t2 primera de v2 (300000).
 * Reserva R2 (cliente C2) con un menor: t3 económica de v3 menor (150000) y t4
 * económica de v4 adulto (150000).
 */
const RESERVAS: CasoLote['datos']['reservas'] = [
  {
    idReserva: 'R1',
    codigoReserva: 'R000001',
    idCliente: 'C1',
    tiquetes: [
      {
        idTiquete: 't1',
        clase: 'ECONOMICA',
        precioPagado: '100000',
        viajero: { idViajero: 'v1', menor: false, claveDocumento: 'd1' },
      },
      {
        idTiquete: 't2',
        clase: 'PRIMERA',
        precioPagado: '300000',
        viajero: { idViajero: 'v2', menor: false, claveDocumento: 'd2' },
      },
    ],
  },
  {
    idReserva: 'R2',
    codigoReserva: 'R000002',
    idCliente: 'C2',
    tiquetes: [
      {
        idTiquete: 't3',
        clase: 'ECONOMICA',
        precioPagado: '150000',
        viajero: { idViajero: 'v3', menor: true, claveDocumento: 'd3' },
      },
      {
        idTiquete: 't4',
        clase: 'ECONOMICA',
        precioPagado: '150000',
        viajero: { idViajero: 'v4', menor: false, claveDocumento: 'd4' },
      },
    ],
  },
];

/** Igual que RESERVAS, pero la reserva con el menor es R000127. */
const RESERVAS_R127: CasoLote['datos']['reservas'] = [
  RESERVAS[0],
  { ...RESERVAS[1], codigoReserva: 'R000127' },
];

/**
 * Igual que RESERVAS, pero el adulto t4 de C2 tiene el mismo documento que t1 de C1 (clave d1):
 * la misma persona comprada por dos clientes (J4).
 */
const RESERVAS_MISMO_DOCUMENTO: CasoLote['datos']['reservas'] = [
  RESERVAS[0],
  {
    ...RESERVAS[1],
    tiquetes: [
      RESERVAS[1].tiquetes[0],
      {
        ...RESERVAS[1].tiquetes[1],
        viajero: { idViajero: 'v4', menor: false, claveDocumento: 'd1' },
      },
    ],
  },
];

/** 1020 misma ruta (REPROGRAMAR), 1031 otra ruta con origen o destino común (REUBICAR). */
const CANDIDATOS: CasoLote['datos']['candidatos'] = [
  { codigo: 1020, accion: 'REPROGRAMAR', cupos: { ECONOMICA: 10, PRIMERA: 2 } },
  { codigo: 1031, accion: 'REUBICAR', cupos: { ECONOMICA: 5, PRIMERA: 5 } },
];

const REINTEGRAR_R2 = [
  { idTiquete: 't3', tipo: 'REINTEGRAR' },
  { idTiquete: 't4', tipo: 'REINTEGRAR' },
];

const SIN_ERRORES = { validacion: [], cupo: [] };

export const CASOS_LOTE: CasoLote[] = [
  {
    nombre: 'lote válido con las tres soluciones',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 4,
        resueltos: 4,
        pendientes: 0,
        reservasPorCorregir: [],
        reprogramados: 1,
        reubicados: 1,
        reintegrados: 2,
        totalReintegrado: '300000',
        cuposUsados: [
          { codigo: 1020, ECONOMICA: 1, PRIMERA: 0 },
          { codigo: 1031, ECONOMICA: 0, PRIMERA: 1 },
        ],
        reservasNuevas: 2,
      },
    },
  },
  {
    nombre:
      'dos tiquetes de la misma reserva al mismo vuelo son una sola reserva nueva',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 4,
        resueltos: 4,
        pendientes: 0,
        reservasPorCorregir: [],
        reprogramados: 2,
        reubicados: 0,
        reintegrados: 2,
        totalReintegrado: '300000',
        cuposUsados: [{ codigo: 1020, ECONOMICA: 1, PRIMERA: 1 }],
        reservasNuevas: 1,
      },
    },
  },
  {
    nombre: 'la reserva con un menor viaja unida al mismo vuelo',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REINTEGRAR' },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 4,
        resueltos: 4,
        pendientes: 0,
        reservasPorCorregir: [],
        reprogramados: 2,
        reubicados: 0,
        reintegrados: 2,
        totalReintegrado: '400000',
        cuposUsados: [{ codigo: 1020, ECONOMICA: 2, PRIMERA: 0 }],
        reservasNuevas: 1,
      },
    },
  },
  {
    nombre: 'vuelo nuevo que no es candidato',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 9999 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje:
            'El vuelo 9999 no está disponible como alternativa para este tiquete.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'REPROGRAMAR a un vuelo de otra ruta',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1031 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje: 'El vuelo 1031 no tiene la misma ruta: usa «Reubicar».',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'REUBICAR a un vuelo de la misma ruta',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REUBICAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje: 'El vuelo 1020 tiene la misma ruta: usa «Reprogramar».',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'REPROGRAMAR sin elegir el vuelo nuevo',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR' },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        { campo: 'resoluciones[0]', mensaje: 'Elige el vuelo nuevo.' },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'reserva con un menor con soluciones distintas',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REINTEGRAR' },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REINTEGRAR' },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [
        {
          campo: 'reserva:R2',
          mensaje:
            'La reserva R000002 incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.',
        },
      ],
      cupo: [],
      resumen: {
        total: 4,
        resueltos: 2,
        pendientes: 2,
        reservasPorCorregir: ['R000002'],
        reprogramados: 0,
        reubicados: 0,
        reintegrados: 2,
        totalReintegrado: '400000',
        cuposUsados: [],
        reservasNuevas: 0,
      },
    },
  },
  {
    nombre:
      'reserva R000127 con un menor y soluciones distintas: resumen no completo y 1 reserva por corregir',
    datos: {
      reservas: RESERVAS_R127,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REINTEGRAR' },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [
        {
          campo: 'reserva:R2',
          mensaje:
            'La reserva R000127 incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.',
        },
      ],
      cupo: [],
      resumen: {
        total: 4,
        resueltos: 2,
        pendientes: 2,
        reservasPorCorregir: ['R000127'],
        reprogramados: 1,
        reubicados: 0,
        reintegrados: 1,
        totalReintegrado: '300000',
        cuposUsados: [{ codigo: 1020, ECONOMICA: 1, PRIMERA: 0 }],
        reservasNuevas: 1,
      },
    },
  },
  {
    nombre: 'reserva con un menor con la misma solución pero distinto vuelo',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REINTEGRAR' },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't4', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
    ],
    esperado: {
      validacion: [
        {
          campo: 'reserva:R2',
          mensaje:
            'La reserva R000002 incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.',
        },
      ],
      cupo: [],
      resumen: {
        total: 4,
        resueltos: 2,
        pendientes: 2,
        reservasPorCorregir: ['R000002'],
        reprogramados: 0,
        reubicados: 0,
        reintegrados: 2,
        totalReintegrado: '400000',
        cuposUsados: [],
        reservasNuevas: 0,
      },
    },
  },
  {
    nombre:
      'RF-20: 4 tiquetes del cliente ya en el vuelo y 2 trasladados pasan de 5',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [
        {
          idCliente: 'C1',
          codigoVuelo: 1020,
          tiquetesPagados: 4,
        },
      ],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje:
            'El comprador ya tendría más de 5 tiquetes en el vuelo 1020.',
        },
        {
          campo: 'resoluciones[1]',
          mensaje:
            'El comprador ya tendría más de 5 tiquetes en el vuelo 1020.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'RF-20: 3 tiquetes ya en el vuelo y 2 trasladados llegan justo a 5',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [
        {
          idCliente: 'C1',
          codigoVuelo: 1020,
          tiquetesPagados: 3,
        },
      ],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_R2,
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre:
      'RF-20: con 5 tiquetes del cliente ya en el vuelo, el tiquete queda sin solución y es pendiente',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [
        {
          idCliente: 'C1',
          codigoVuelo: 1020,
          tiquetesPagados: 5,
        },
      ],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje:
            'El comprador ya tendría más de 5 tiquetes en el vuelo 1020.',
        },
      ],
      cupo: [],
      resumen: {
        total: 4,
        resueltos: 3,
        pendientes: 1,
        reservasPorCorregir: [],
        reprogramados: 0,
        reubicados: 0,
        reintegrados: 3,
        totalReintegrado: '600000',
        cuposUsados: [],
        reservasNuevas: 0,
      },
    },
  },
  {
    nombre:
      'RF-20 cuenta por cliente: los tiquetes de otro comprador en el vuelo no suman',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [
        {
          idCliente: 'C2',
          codigoVuelo: 1020,
          tiquetesPagados: 5,
        },
      ],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre: 'J4: el documento ya tiene un tiquete activo en el vuelo nuevo',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [{ codigoVuelo: 1020, claves: ['d1'] }],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre:
      'J4: el documento activo en el vuelo nuevo es de otro cliente y también cuenta',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [{ idCliente: 'C2', codigoVuelo: 1020, tiquetesPagados: 1 }],
      documentosActivos: [{ codigoVuelo: 1020, claves: ['d1'] }],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[0]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'J4: el documento activo está en otro vuelo y no cuenta',
    datos: {
      reservas: RESERVAS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [{ codigoVuelo: 1031, claves: ['d1'] }],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      ...REINTEGRAR_R2,
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre:
      'J4: dos resoluciones del lote con el mismo documento al mismo vuelo, de distintos clientes',
    datos: {
      reservas: RESERVAS_MISMO_DOCUMENTO,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [
        {
          campo: 'resoluciones[3]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'J4: el mismo documento en dos vuelos distintos del lote no choca',
    datos: {
      reservas: RESERVAS_MISMO_DOCUMENTO,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
      { idTiquete: 't4', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre: 'cupo acumulado: tres económicas a un vuelo con 2 cupos',
    datos: {
      reservas: RESERVAS,
      candidatos: [
        {
          codigo: 1020,
          accion: 'REPROGRAMAR',
          cupos: { ECONOMICA: 2, PRIMERA: 2 },
        },
        CANDIDATOS[1],
      ],
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [],
      cupo: [
        {
          campo: 'vuelo:1020:ECONOMICA',
          mensaje:
            'El vuelo 1020 tiene 2 cupos libres en económica y el lote le asigna 3.',
        },
      ],
    },
  },
  {
    nombre: 'cupo acumulado en singular y en las dos clases',
    datos: {
      reservas: RESERVAS,
      candidatos: [
        {
          codigo: 1020,
          accion: 'REPROGRAMAR',
          cupos: { ECONOMICA: 1, PRIMERA: 0 },
        },
        CANDIDATOS[1],
      ],
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [],
      cupo: [
        {
          campo: 'vuelo:1020:ECONOMICA',
          mensaje:
            'El vuelo 1020 tiene 1 cupo libre en económica y el lote le asigna 3.',
        },
        {
          campo: 'vuelo:1020:PRIMERA',
          mensaje:
            'El vuelo 1020 tiene 0 cupos libres en primera y el lote le asigna 1.',
        },
      ],
    },
  },
  {
    nombre: 'cupo justo: tantas económicas como cupos libres',
    datos: {
      reservas: RESERVAS,
      candidatos: [
        {
          codigo: 1020,
          accion: 'REPROGRAMAR',
          cupos: { ECONOMICA: 3, PRIMERA: 0 },
        },
        CANDIDATOS[1],
      ],
      ocupacion: [],
      documentosActivos: [],
    },
    resoluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: SIN_ERRORES,
  },
];

/**
 * Acción que ofrece un candidato (V10). Rutas como ids de ciudad: el vuelo
 * cancelado va de A a B.
 */
export const CASOS_ACCION: {
  nombre: string;
  candidato: { idOrigen: string; idDestino: string };
  esperado: 'REPROGRAMAR' | 'REUBICAR' | null;
}[] = [
  {
    nombre: 'misma ruta',
    candidato: { idOrigen: 'A', idDestino: 'B' },
    esperado: 'REPROGRAMAR',
  },
  {
    nombre: 'mismo origen, otro destino',
    candidato: { idOrigen: 'A', idDestino: 'C' },
    esperado: 'REUBICAR',
  },
  {
    nombre: 'otro origen, mismo destino',
    candidato: { idOrigen: 'D', idDestino: 'B' },
    esperado: 'REUBICAR',
  },
  {
    nombre: 'ruta inversa no sirve',
    candidato: { idOrigen: 'B', idDestino: 'A' },
    esperado: null,
  },
  {
    nombre: 'ruta sin nada en común',
    candidato: { idOrigen: 'C', idDestino: 'D' },
    esperado: null,
  },
];
