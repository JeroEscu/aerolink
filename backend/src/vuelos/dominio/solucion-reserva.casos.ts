/**
 * TABLA DE CASOS de las reglas de la solución de una reserva (HU-12; E6, V10,
 * RF-20, RF-26 con J4, RF-27). Reemplaza a `lote-fuerza-mayor.casos.ts`: la
 * reserva ya no se resuelve dentro de un lote del vuelo.
 *
 * Es datos puros (sin imports, solo cadenas y números) para que el frontend la
 * copie tal cual a `features/mis-viajes/solucion/reglas-solucion.casos.ts` y su
 * `reglas-solucion.spec.ts` compruebe la misma salida que
 * `solucion-reserva.spec.ts`. La entrada tiene la forma de
 * `GET /api/reservas/:id/solucion` (solo los campos que usan las reglas) más las
 * soluciones del `POST`. `esperado.validacion` y `esperado.cupo` son los
 * `{ campo, mensaje }` exactos, en orden. Si cambia una regla o un mensaje, se
 * cambia aquí y en las dos copias.
 */

export interface CasoSolucion {
  nombre: string;
  datos: {
    reserva: {
      idReserva: string;
      codigoReserva: string;
      idCliente: string;
      tiquetes: {
        idTiquete: string;
        clase: string;
        precioPagado: string;
        viajero: { idViajero: string; menor: boolean; claveDocumento: string };
      }[];
    };
    candidatos: {
      codigo: number;
      accion: string;
      cupos: { ECONOMICA: number; PRIMERA: number };
    }[];
    ocupacion: { codigoVuelo: number; tiquetesPagados: number }[];
    documentosActivos: { codigoVuelo: number; claves: string[] }[];
  };
  soluciones: {
    idTiquete: string;
    tipo: string;
    codigoVueloNuevo?: number;
  }[];
  esperado: {
    validacion: { campo: string; mensaje: string }[];
    cupo: { campo: string; mensaje: string }[];
    /**
     * Resumen (`resumirSolucion`), solo en los casos en los que importa. Cuenta
     * como resuelto el viajero con solución válida y reserva sin conflicto.
     */
    resumen?: {
      total: number;
      resueltos: number;
      pendientes: number;
      menorSinUnificar: boolean;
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
 * Reserva R1 (cliente C1), tres adultos: t1 económica (100000), t2 primera
 * (300000) y t3 económica (80000).
 */
const RESERVA_ADULTOS: CasoSolucion['datos']['reserva'] = {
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
    {
      idTiquete: 't3',
      clase: 'ECONOMICA',
      precioPagado: '80000',
      viajero: { idViajero: 'v3', menor: false, claveDocumento: 'd3' },
    },
  ],
};

/** Reserva R2 (cliente C1) con un menor: t4 económica menor y t5 económica adulto, 150000 cada uno. */
const RESERVA_MENOR: CasoSolucion['datos']['reserva'] = {
  idReserva: 'R2',
  codigoReserva: 'R000002',
  idCliente: 'C1',
  tiquetes: [
    {
      idTiquete: 't4',
      clase: 'ECONOMICA',
      precioPagado: '150000',
      viajero: { idViajero: 'v4', menor: true, claveDocumento: 'd4' },
    },
    {
      idTiquete: 't5',
      clase: 'ECONOMICA',
      precioPagado: '150000',
      viajero: { idViajero: 'v5', menor: false, claveDocumento: 'd5' },
    },
  ],
};

/** Igual que RESERVA_MENOR, pero con el código R000127. */
const RESERVA_MENOR_R127: CasoSolucion['datos']['reserva'] = {
  ...RESERVA_MENOR,
  codigoReserva: 'R000127',
};

/**
 * Igual que RESERVA_ADULTOS, pero el viajero t3 tiene el mismo documento que t1
 * (clave d1): la misma persona dos veces en la reserva (J4).
 */
const RESERVA_MISMO_DOCUMENTO: CasoSolucion['datos']['reserva'] = {
  ...RESERVA_ADULTOS,
  tiquetes: [
    RESERVA_ADULTOS.tiquetes[0],
    RESERVA_ADULTOS.tiquetes[1],
    {
      ...RESERVA_ADULTOS.tiquetes[2],
      viajero: { idViajero: 'v3', menor: false, claveDocumento: 'd1' },
    },
  ],
};

/** Reserva R3 (cliente C1), tres adultos en económica de 50000. */
const RESERVA_TRES_ECONOMICAS: CasoSolucion['datos']['reserva'] = {
  idReserva: 'R3',
  codigoReserva: 'R000003',
  idCliente: 'C1',
  tiquetes: ['t6', 't7', 't8'].map((idTiquete, n) => ({
    idTiquete,
    clase: 'ECONOMICA',
    precioPagado: '50000',
    viajero: {
      idViajero: `v${6 + n}`,
      menor: false,
      claveDocumento: `d${6 + n}`,
    },
  })),
};

/** 1020 misma ruta (REPROGRAMAR), 1031 otra ruta con origen o destino común (REUBICAR). */
const CANDIDATOS: CasoSolucion['datos']['candidatos'] = [
  { codigo: 1020, accion: 'REPROGRAMAR', cupos: { ECONOMICA: 10, PRIMERA: 2 } },
  { codigo: 1031, accion: 'REUBICAR', cupos: { ECONOMICA: 5, PRIMERA: 5 } },
];

/** Los dos anteriores y 1032, otro vuelo de REUBICAR. */
const CANDIDATOS_Y_OTRO_REUBICAR: CasoSolucion['datos']['candidatos'] = [
  ...CANDIDATOS,
  { codigo: 1032, accion: 'REUBICAR', cupos: { ECONOMICA: 5, PRIMERA: 5 } },
];

const REINTEGRAR_T2_T3 = [
  { idTiquete: 't2', tipo: 'REINTEGRAR' },
  { idTiquete: 't3', tipo: 'REINTEGRAR' },
];

const SIN_ERRORES = { validacion: [], cupo: [] };

/** Resumen de una reserva con el menor sin unificar: nadie queda resuelto. */
const RESUMEN_MENOR_SIN_UNIFICAR = {
  total: 2,
  resueltos: 0,
  pendientes: 2,
  menorSinUnificar: true,
  reprogramados: 0,
  reubicados: 0,
  reintegrados: 0,
  totalReintegrado: '0',
  cuposUsados: [],
  reservasNuevas: 0,
};

const MENSAJE_MENOR_R2 =
  'Tu reserva R000002 incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.';

export const CASOS_SOLUCION: CasoSolucion[] = [
  {
    nombre: 'solución válida con las tres soluciones',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
      { idTiquete: 't3', tipo: 'REINTEGRAR' },
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 3,
        resueltos: 3,
        pendientes: 0,
        menorSinUnificar: false,
        reprogramados: 1,
        reubicados: 1,
        reintegrados: 1,
        totalReintegrado: '80000',
        cuposUsados: [
          { codigo: 1020, ECONOMICA: 1, PRIMERA: 0 },
          { codigo: 1031, ECONOMICA: 0, PRIMERA: 1 },
        ],
        reservasNuevas: 2,
      },
    },
  },
  {
    nombre: 'dos viajeros al mismo vuelo son una sola reserva nueva',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't3', tipo: 'REINTEGRAR' },
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 3,
        resueltos: 3,
        pendientes: 0,
        menorSinUnificar: false,
        reprogramados: 2,
        reubicados: 0,
        reintegrados: 1,
        totalReintegrado: '80000',
        cuposUsados: [{ codigo: 1020, ECONOMICA: 1, PRIMERA: 1 }],
        reservasNuevas: 1,
      },
    },
  },
  {
    nombre: 'la reserva con un menor viaja unida al mismo vuelo',
    datos: {
      reserva: RESERVA_MENOR,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't5', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 2,
        resueltos: 2,
        pendientes: 0,
        menorSinUnificar: false,
        reprogramados: 2,
        reubicados: 0,
        reintegrados: 0,
        totalReintegrado: '0',
        cuposUsados: [{ codigo: 1020, ECONOMICA: 2, PRIMERA: 0 }],
        reservasNuevas: 1,
      },
    },
  },
  {
    nombre: 'la reserva con un menor se reembolsa unida',
    datos: {
      reserva: RESERVA_MENOR,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't4', tipo: 'REINTEGRAR' },
      { idTiquete: 't5', tipo: 'REINTEGRAR' },
    ],
    esperado: {
      ...SIN_ERRORES,
      resumen: {
        total: 2,
        resueltos: 2,
        pendientes: 0,
        menorSinUnificar: false,
        reprogramados: 0,
        reubicados: 0,
        reintegrados: 2,
        totalReintegrado: '300000',
        cuposUsados: [],
        reservasNuevas: 0,
      },
    },
  },
  {
    nombre: 'vuelo nuevo que no es candidato',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 9999 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[0]',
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
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1031 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[0]',
          mensaje: 'El vuelo 1031 no tiene la misma ruta: usa «Reubicar».',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'REUBICAR a un vuelo de la misma ruta',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REUBICAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[0]',
          mensaje: 'El vuelo 1020 tiene la misma ruta: usa «Reprogramar».',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'REPROGRAMAR sin elegir el vuelo nuevo',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [{ idTiquete: 't1', tipo: 'REPROGRAMAR' }, ...REINTEGRAR_T2_T3],
    esperado: {
      validacion: [
        { campo: 'soluciones[0]', mensaje: 'Elige el vuelo nuevo.' },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'reserva con un menor con soluciones distintas',
    datos: {
      reserva: RESERVA_MENOR,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't4', tipo: 'REINTEGRAR' },
      { idTiquete: 't5', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [{ campo: 'reserva', mensaje: MENSAJE_MENOR_R2 }],
      cupo: [],
      resumen: RESUMEN_MENOR_SIN_UNIFICAR,
    },
  },
  {
    nombre:
      'reserva R000127 con un menor y soluciones distintas: el resumen no está completo y marca el conflicto',
    datos: {
      reserva: RESERVA_MENOR_R127,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't5', tipo: 'REINTEGRAR' },
    ],
    esperado: {
      validacion: [
        {
          campo: 'reserva',
          mensaje:
            'Tu reserva R000127 incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.',
        },
      ],
      cupo: [],
      resumen: RESUMEN_MENOR_SIN_UNIFICAR,
    },
  },
  {
    nombre: 'reserva con un menor con distinta solución y distinto vuelo',
    datos: {
      reserva: RESERVA_MENOR,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't4', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't5', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
    ],
    esperado: {
      validacion: [{ campo: 'reserva', mensaje: MENSAJE_MENOR_R2 }],
      cupo: [],
      resumen: RESUMEN_MENOR_SIN_UNIFICAR,
    },
  },
  {
    nombre: 'reserva con un menor con la misma solución pero distinto vuelo',
    datos: {
      reserva: RESERVA_MENOR,
      candidatos: CANDIDATOS_Y_OTRO_REUBICAR,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't4', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
      { idTiquete: 't5', tipo: 'REUBICAR', codigoVueloNuevo: 1032 },
    ],
    esperado: {
      validacion: [{ campo: 'reserva', mensaje: MENSAJE_MENOR_R2 }],
      cupo: [],
      resumen: RESUMEN_MENOR_SIN_UNIFICAR,
    },
  },
  {
    nombre:
      'RF-20: 4 tiquetes del comprador ya en el vuelo y 2 trasladados pasan de 5',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [{ codigoVuelo: 1020, tiquetesPagados: 4 }],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't3', tipo: 'REINTEGRAR' },
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[0]',
          mensaje: 'Ya tendrías más de 5 tiquetes en el vuelo 1020.',
        },
        {
          campo: 'soluciones[1]',
          mensaje: 'Ya tendrías más de 5 tiquetes en el vuelo 1020.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'RF-20: 3 tiquetes ya en el vuelo y 2 trasladados llegan justo a 5',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [{ codigoVuelo: 1020, tiquetesPagados: 3 }],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't3', tipo: 'REINTEGRAR' },
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre:
      'RF-20: con 5 tiquetes del comprador ya en el vuelo, el viajero queda sin solución válida y es pendiente',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [{ codigoVuelo: 1020, tiquetesPagados: 5 }],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[0]',
          mensaje: 'Ya tendrías más de 5 tiquetes en el vuelo 1020.',
        },
      ],
      cupo: [],
      resumen: {
        total: 3,
        resueltos: 2,
        pendientes: 1,
        menorSinUnificar: false,
        reprogramados: 0,
        reubicados: 0,
        reintegrados: 2,
        totalReintegrado: '380000',
        cuposUsados: [],
        reservasNuevas: 0,
      },
    },
  },
  {
    nombre: 'RF-20 cuenta por vuelo: los 5 tiquetes en otro vuelo no suman',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [{ codigoVuelo: 1031, tiquetesPagados: 5 }],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre: 'J4: el documento ya tiene un tiquete activo en el vuelo nuevo',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [{ codigoVuelo: 1020, claves: ['d1'] }],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[0]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre: 'J4: el documento activo está en otro vuelo y no cuenta',
    datos: {
      reserva: RESERVA_ADULTOS,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [{ codigoVuelo: 1031, claves: ['d1'] }],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      ...REINTEGRAR_T2_T3,
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre:
      'J4: dos viajeros de la reserva con el mismo documento al mismo vuelo',
    datos: {
      reserva: RESERVA_MISMO_DOCUMENTO,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [
        {
          campo: 'soluciones[2]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ],
      cupo: [],
    },
  },
  {
    nombre:
      'J4: el mismo documento en dos vuelos distintos de la solución no choca',
    datos: {
      reserva: RESERVA_MISMO_DOCUMENTO,
      candidatos: CANDIDATOS,
      ocupacion: [],
      documentosActivos: [],
    },
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
      { idTiquete: 't3', tipo: 'REUBICAR', codigoVueloNuevo: 1031 },
    ],
    esperado: SIN_ERRORES,
  },
  {
    nombre: 'cupo acumulado: tres económicas a un vuelo con 2 cupos',
    datos: {
      reserva: RESERVA_TRES_ECONOMICAS,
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
    soluciones: [
      { idTiquete: 't6', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't7', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't8', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [],
      cupo: [
        {
          campo: 'vuelo:1020:ECONOMICA',
          mensaje:
            'El vuelo 1020 tiene 2 cupos libres en económica y elegiste 3.',
        },
      ],
      resumen: {
        total: 3,
        resueltos: 3,
        pendientes: 0,
        menorSinUnificar: false,
        reprogramados: 3,
        reubicados: 0,
        reintegrados: 0,
        totalReintegrado: '0',
        cuposUsados: [{ codigo: 1020, ECONOMICA: 3, PRIMERA: 0 }],
        reservasNuevas: 1,
      },
    },
  },
  {
    nombre: 'cupo acumulado en singular y en las dos clases',
    datos: {
      reserva: RESERVA_ADULTOS,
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
    soluciones: [
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't3', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
    ],
    esperado: {
      validacion: [],
      cupo: [
        {
          campo: 'vuelo:1020:ECONOMICA',
          mensaje:
            'El vuelo 1020 tiene 1 cupo libre en económica y elegiste 2.',
        },
        {
          campo: 'vuelo:1020:PRIMERA',
          mensaje:
            'El vuelo 1020 tiene 0 cupos libres en primera y elegiste 1.',
        },
      ],
    },
  },
  {
    nombre: 'cupo justo: tantas económicas como cupos libres',
    datos: {
      reserva: RESERVA_TRES_ECONOMICAS,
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
    soluciones: [
      { idTiquete: 't6', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't7', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
      { idTiquete: 't8', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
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
