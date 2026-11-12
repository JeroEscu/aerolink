import { DateTime } from 'luxon';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { aInstante } from '../vuelos/dominio/hora-vuelo';

/**
 * Datos de `seed:demo` (T5, plan §8). Tabla pura: sin base de datos ni reloj
 * propio; las salidas se calculan con `salidaDemo` a partir de «ahora».
 */

/** Imágenes de muestra, en `backend/semillas/imagenes/`. */
export const IMAGENES_DEMO = [
  'vuelo1.jpg',
  'vuelo2.jpg',
  'vuelo3.jpg',
] as const;
export type ImagenDemo = (typeof IMAGENES_DEMO)[number];

export interface PromocionDemo {
  porcentaje: number;
  activa: boolean;
}

export interface VueloDemo {
  /** Posición en la tabla (1 a 25); el orden de inserción fija el código. */
  numero: number;
  origen: string;
  destino: string;
  /** Días desde hoy en la zona del origen; con `hora`. */
  dia?: number;
  /** Hora local del origen, `HH:mm`. */
  hora?: string;
  /** Alternativa a `dia`/`hora`: sale dentro de tantos minutos (salta V2). */
  enMinutos?: number;
  estado: EstadoVuelo;
  costoEconomica: number;
  costoPrimera: number;
  promociones: PromocionDemo[];
  /** Tiquetes PAGADOS por clase, en reservas de 1 a 5 de una sola clase. */
  ventas?: { economica: number; primera: number };
  /** Reservas explícitas además de `ventas` (PAGADAS especiales o RESERVADA vigentes). */
  reservasExtra?: ReservaExtraDemo[];
  /**
   * Cancelación por fuerza mayor ya sembrada (011): una reserva PAGADA de este
   * vuelo cuyos tiquetes se reubicaron a otro, con su reserva derivada y la
   * noticia CANCELACION. Solo en vuelos CANCELADO.
   */
  cancelacionSembrada?: CancelacionSembradaDemo;
  imagen?: ImagenDemo;
}

export interface TiqueteExtraDemo {
  clase: Clase;
  /** Viajero menor de edad (9 años) que viaja con un adulto de su reserva (RF-27). */
  menor?: boolean;
}

export interface ReservaExtraDemo {
  estado: 'PAGADA' | 'RESERVADA';
  tiquetes: TiqueteExtraDemo[];
}

export interface CancelacionSembradaDemo {
  /** Motivo que lleva la noticia CANCELACION. */
  motivo: string;
  /** Clases de los tiquetes de la reserva afectada. */
  tiquetes: Clase[];
  /** Número (de la tabla) del vuelo al que se reubicaron. */
  numeroVueloNuevo: number;
}

const programado = EstadoVuelo.PROGRAMADO;

/** Orden de inserción: los 6 últimos son los destacados del inicio (P8). */
export const VUELOS_DEMO: readonly VueloDemo[] = [
  {
    numero: 1,
    origen: 'Pereira',
    destino: 'Bogotá',
    dia: 1,
    hora: '07:00',
    estado: programado,
    costoEconomica: 160_000,
    costoPrimera: 340_000,
    promociones: [],
    imagen: 'vuelo1.jpg',
  },
  {
    numero: 2,
    origen: 'Bogotá',
    destino: 'Cali',
    dia: -2,
    hora: '09:00',
    estado: EstadoVuelo.REALIZADO,
    costoEconomica: 150_000,
    costoPrimera: 320_000,
    promociones: [],
  },
  {
    numero: 3,
    origen: 'Medellín',
    destino: 'Bogotá',
    enMinutos: 20,
    estado: programado,
    costoEconomica: 140_000,
    costoPrimera: 300_000,
    promociones: [],
  },
  {
    numero: 4,
    origen: 'Pereira',
    destino: 'Cartagena',
    dia: 6,
    hora: '10:00',
    estado: EstadoVuelo.CANCELADO,
    costoEconomica: 230_000,
    costoPrimera: 480_000,
    promociones: [{ porcentaje: 15, activa: false }],
    cancelacionSembrada: {
      motivo: 'Cierre del aeropuerto por tormenta eléctrica',
      tiquetes: [Clase.ECONOMICA, Clase.ECONOMICA],
      numeroVueloNuevo: 1,
    },
  },
  {
    numero: 5,
    origen: 'Leticia',
    destino: 'Bogotá',
    dia: 3,
    hora: '11:30',
    estado: programado,
    costoEconomica: 420_000,
    costoPrimera: 900_000,
    promociones: [],
  },
  {
    numero: 6,
    origen: 'Bucaramanga',
    destino: 'Medellín',
    dia: 6,
    hora: '16:00',
    estado: programado,
    costoEconomica: 190_000,
    costoPrimera: 390_000,
    promociones: [],
  },
  {
    numero: 7,
    origen: 'Londres',
    destino: 'Bogotá',
    dia: 5,
    hora: '12:15',
    estado: programado,
    costoEconomica: 3_200_000,
    costoPrimera: 7_500_000,
    promociones: [],
  },
  {
    numero: 8,
    origen: 'Pereira',
    destino: 'Madrid',
    dia: 10,
    hora: '22:30',
    estado: programado,
    costoEconomica: 3_500_000,
    costoPrimera: 8_200_000,
    promociones: [],
    imagen: 'vuelo2.jpg',
  },
  {
    numero: 9,
    origen: 'Nueva York',
    destino: 'Cali',
    dia: 8,
    hora: '23:10',
    estado: programado,
    costoEconomica: 2_600_000,
    costoPrimera: 6_100_000,
    promociones: [{ porcentaje: 20, activa: true }],
  },
  {
    numero: 10,
    origen: 'Santa Marta',
    destino: 'Bogotá',
    dia: 2,
    hora: '08:10',
    estado: programado,
    costoEconomica: 210_000,
    costoPrimera: 450_000,
    promociones: [],
    ventas: { economica: 4, primera: 2 },
  },
  {
    numero: 11,
    origen: 'Cartagena',
    destino: 'Bogotá',
    dia: 5,
    hora: '10:45',
    estado: programado,
    costoEconomica: 180_000,
    costoPrimera: 380_000,
    promociones: [],
    // 120 + 22 pagados y 2 + 1 reservados: 122 económica y 23 primera ocupados.
    ventas: { economica: 120, primera: 22 },
    reservasExtra: [
      {
        estado: 'RESERVADA',
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      },
      { estado: 'RESERVADA', tiquetes: [{ clase: Clase.PRIMERA }] },
    ],
  },
  {
    numero: 12,
    origen: 'Cartagena',
    destino: 'Miami',
    dia: 7,
    hora: '08:05',
    estado: programado,
    costoEconomica: 1_900_000,
    costoPrimera: 4_300_000,
    promociones: [],
  },
  {
    numero: 13,
    origen: 'Bogotá',
    destino: 'Buenos Aires',
    dia: 15,
    hora: '09:00',
    estado: programado,
    costoEconomica: 2_800_000,
    costoPrimera: 6_400_000,
    promociones: [
      { porcentaje: 10, activa: false },
      { porcentaje: 25, activa: true },
    ],
  },
  {
    numero: 14,
    origen: 'Miami',
    destino: 'Pereira',
    dia: 20,
    hora: '15:00',
    estado: programado,
    costoEconomica: 1_700_000,
    costoPrimera: 3_900_000,
    promociones: [],
  },
  {
    numero: 15,
    origen: 'Barranquilla',
    destino: 'Cali',
    dia: 18,
    hora: '12:00',
    estado: programado,
    costoEconomica: 260_000,
    costoPrimera: 520_000,
    promociones: [],
    // Solo reservas sin pagar (HU12-V7).
    reservasExtra: [
      {
        estado: 'RESERVADA',
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      },
      { estado: 'RESERVADA', tiquetes: [{ clase: Clase.PRIMERA }] },
    ],
  },
  {
    numero: 16,
    origen: 'Bogotá',
    destino: 'Londres',
    dia: 25,
    hora: '20:00',
    estado: programado,
    costoEconomica: 3_300_000,
    costoPrimera: 7_800_000,
    promociones: [{ porcentaje: 10, activa: true }],
  },
  {
    numero: 17,
    origen: 'Medellín',
    destino: 'Bogotá',
    dia: 13,
    hora: '18:30',
    estado: programado,
    costoEconomica: 175_000,
    costoPrimera: 360_000,
    promociones: [],
  },
  {
    numero: 18,
    origen: 'Medellín',
    destino: 'Bogotá',
    dia: 14,
    hora: '06:40',
    estado: programado,
    costoEconomica: 170_000,
    costoPrimera: 355_000,
    promociones: [{ porcentaje: 10, activa: true }],
  },
  {
    numero: 19,
    origen: 'Bogotá',
    destino: 'Medellín',
    dia: 11,
    hora: '07:30',
    estado: programado,
    costoEconomica: 165_000,
    costoPrimera: 350_000,
    promociones: [],
    // Primera llena: candidato sin cupo en esa clase para el vuelo 24.
    ventas: { economica: 0, primera: 25 },
  },
  {
    numero: 20,
    origen: 'Bogotá',
    destino: 'Medellín',
    dia: 12,
    hora: '18:45',
    estado: programado,
    costoEconomica: 168_000,
    costoPrimera: 352_000,
    promociones: [],
  },
  {
    numero: 21,
    origen: 'Madrid',
    destino: 'Medellín',
    dia: 9,
    hora: '11:00',
    estado: programado,
    costoEconomica: 3_400_000,
    costoPrimera: 8_000_000,
    promociones: [],
  },
  {
    numero: 22,
    origen: 'Cali',
    destino: 'Cartagena',
    dia: 2,
    hora: '06:15',
    estado: programado,
    costoEconomica: 240_000,
    costoPrimera: 500_000,
    promociones: [],
    ventas: { economica: 0, primera: 25 },
  },
  {
    numero: 23,
    origen: 'Bogotá',
    destino: 'Miami',
    dia: 3,
    hora: '06:50',
    estado: programado,
    costoEconomica: 1_800_000,
    costoPrimera: 4_100_000,
    promociones: [{ porcentaje: 10, activa: true }],
  },
  {
    numero: 24,
    origen: 'Bogotá',
    destino: 'Medellín',
    dia: 1,
    hora: '14:20',
    estado: programado,
    costoEconomica: 185_000,
    costoPrimera: 410_000,
    promociones: [{ porcentaje: 15, activa: true }],
    imagen: 'vuelo3.jpg',
    // Pagados en las dos clases, una reserva con un adulto y un menor, y 3 sin pagar.
    ventas: { economica: 40, primera: 10 },
    reservasExtra: [
      {
        estado: 'PAGADA',
        tiquetes: [
          { clase: Clase.PRIMERA },
          { clase: Clase.ECONOMICA, menor: true },
        ],
      },
      {
        estado: 'RESERVADA',
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      },
      { estado: 'RESERVADA', tiquetes: [{ clase: Clase.ECONOMICA }] },
      { estado: 'RESERVADA', tiquetes: [{ clase: Clase.PRIMERA }] },
    ],
  },
  {
    numero: 25,
    origen: 'Cartagena',
    destino: 'Bogotá',
    dia: 4,
    hora: '17:20',
    estado: programado,
    costoEconomica: 200_000,
    costoPrimera: 430_000,
    promociones: [],
    ventas: { economica: 125, primera: 25 },
  },
];

/** Nombres de las ciudades que usa la tabla (se buscan por nombre en la base). */
export const CIUDADES_DEMO: readonly string[] = [
  ...new Set(VUELOS_DEMO.flatMap((v) => [v.origen, v.destino])),
];

/** Tiquetes que caben en una reserva de la semilla. */
export const TIQUETES_POR_RESERVA = 5;

/**
 * Salida del vuelo: «ahora + minutos», o el día relativo a hoy (en la zona del
 * origen) a la hora local del origen. Si esa hora no existe por el cambio de
 * horario, se usa una hora después.
 */
export function salidaDemo(
  vuelo: VueloDemo,
  zonaOrigen: string,
  ahora: Date,
): Date {
  if (vuelo.enMinutos !== undefined) {
    return new Date(ahora.getTime() + vuelo.enMinutos * 60_000);
  }
  if (vuelo.dia === undefined || vuelo.hora === undefined) {
    throw new Error(`El vuelo ${vuelo.numero} no tiene salida.`);
  }
  const fecha = DateTime.fromJSDate(ahora, { zone: zonaOrigen })
    .startOf('day')
    .plus({ days: vuelo.dia })
    .toFormat('yyyy-MM-dd');
  const exacta = aInstante(fecha, vuelo.hora, zonaOrigen);
  if (exacta) {
    return exacta;
  }
  const [h, m] = vuelo.hora.split(':').map(Number);
  const siguiente = `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const desplazada = aInstante(fecha, siguiente, zonaOrigen);
  if (!desplazada) {
    throw new Error(`No se pudo calcular la salida del vuelo ${vuelo.numero}.`);
  }
  return desplazada;
}

/** Un tiquete de la semilla: clase y el viajero (documento) que lo usa. */
export interface TiqueteSembradoDemo {
  clase: Clase;
  documento: string;
  menor: boolean;
}

/** Una reserva de la semilla. */
export interface ReservaDemo {
  numeroVuelo: number;
  estado: 'PAGADA' | 'RESERVADA';
  /** Usuario del cliente comprador (uno por reserva, salvo la reserva derivada). */
  comprador: string;
  tiquetes: TiqueteSembradoDemo[];
  /** Reserva derivada (011): posición, en la lista, de su reserva de origen. */
  indiceOrigen?: number;
  /** Reserva de origen cuyos tiquetes se reubicaron: todos van al mismo vuelo. */
  reubicadaAVuelo?: number;
}

/** Usuario del comprador número `n` (1, 2, 3…): `comprador001.demo`. */
export const usuarioComprador = (n: number): string =>
  `comprador${String(n).padStart(3, '0')}.demo`;

/** Documento de viajero de la semilla: `DEMO000001`, `DEMO000002`… */
export const documentoDemo = (n: number): string =>
  `DEMO${String(n).padStart(6, '0')}`;

/**
 * Reparte las ventas y las reservas de cada vuelo (011): un comprador por
 * reserva (RF-20: nadie pasa de 5 tiquetes en un vuelo), un viajero distinto por
 * tiquete (RF-26) y ningún menor sin un adulto en su reserva (RF-27). Los
 * documentos y compradores se numeran en el orden de la lista. La cancelación
 * sembrada agrega la reserva de origen (comprador `CLIENTE_COMPRADOR_DEMO`) y su
 * reserva derivada en el vuelo nuevo, con los mismos viajeros.
 */
export function reservasDemo(
  vuelos: readonly VueloDemo[] = VUELOS_DEMO,
): ReservaDemo[] {
  const reservas: ReservaDemo[] = [];
  let compradores = 0;
  let viajeros = 0;
  const tiquetesDe = (clases: TiqueteExtraDemo[]): TiqueteSembradoDemo[] =>
    clases.map((t) => {
      viajeros += 1;
      return {
        clase: t.clase,
        documento: documentoDemo(viajeros),
        menor: t.menor ?? false,
      };
    });
  const agregar = (
    numeroVuelo: number,
    estado: ReservaDemo['estado'],
    clases: TiqueteExtraDemo[],
  ) => {
    compradores += 1;
    reservas.push({
      numeroVuelo,
      estado,
      comprador: usuarioComprador(compradores),
      tiquetes: tiquetesDe(clases),
    });
  };
  for (const v of vuelos) {
    const porClase: [Clase, number][] = [
      [Clase.ECONOMICA, v.ventas?.economica ?? 0],
      [Clase.PRIMERA, v.ventas?.primera ?? 0],
    ];
    for (const [clase, total] of porClase) {
      for (let resto = total; resto > 0; resto -= TIQUETES_POR_RESERVA) {
        agregar(
          v.numero,
          'PAGADA',
          Array.from({ length: Math.min(TIQUETES_POR_RESERVA, resto) }, () => ({
            clase,
          })),
        );
      }
    }
    for (const extra of v.reservasExtra ?? []) {
      agregar(v.numero, extra.estado, extra.tiquetes);
    }
    const c = v.cancelacionSembrada;
    if (c) {
      const origen: ReservaDemo = {
        numeroVuelo: v.numero,
        estado: 'PAGADA',
        comprador: CLIENTE_COMPRADOR_DEMO,
        tiquetes: tiquetesDe(c.tiquetes.map((clase) => ({ clase }))),
        reubicadaAVuelo: c.numeroVueloNuevo,
      };
      reservas.push(origen);
      reservas.push({
        numeroVuelo: c.numeroVueloNuevo,
        estado: 'PAGADA',
        comprador: CLIENTE_COMPRADOR_DEMO,
        tiquetes: origen.tiquetes.map((t) => ({ ...t })),
        indiceOrigen: reservas.length - 1,
      });
    }
  }
  return reservas;
}

export interface ClienteDemo {
  usuario: string;
  correo: string;
  nombres: string;
  apellidos: string;
  dni: string;
  fechaNacimiento: string;
  genero: 'FEMENINO' | 'MASCULINO';
  direccionFacturacion: string;
  numeroTarjeta: string;
  titularTarjeta: string;
}

/**
 * Saldo inicial de la tarjeta de cada cliente de prueba (011). Cubre las ventas
 * sembradas, que **no** lo descuentan (sus movimientos PAGO existen igual).
 */
export const SALDO_TARJETA_DEMO = 500_000_000;

/** Dominio de los correos de prueba (T5, BD-5): el seed solo borra clientes con él. */
export const DOMINIO_DEMO = '@example.test';

/**
 * Clientes fijos: `camila.demo` queda libre para mostrar las búsquedas
 * guardadas y `andres.demo` compra la reserva de la cancelación sembrada. El
 * resto de los compradores (uno por reserva) se generan con `compradoresDemo`.
 * Lugar de nacimiento: Colombia, Risaralda, Pereira.
 */
export const CLIENTES_DEMO: readonly ClienteDemo[] = [
  {
    usuario: 'camila.demo',
    correo: `camila.demo${DOMINIO_DEMO}`,
    nombres: 'Camila',
    apellidos: 'Rojas Demo',
    dni: '1000000001',
    fechaNacimiento: '1995-04-12',
    genero: 'FEMENINO',
    direccionFacturacion: 'Calle 10 # 5-20, Pereira',
    numeroTarjeta: '4000000000000001',
    titularTarjeta: 'Camila Rojas',
  },
  {
    usuario: 'andres.demo',
    correo: `andres.demo${DOMINIO_DEMO}`,
    nombres: 'Andrés',
    apellidos: 'Gómez Demo',
    dni: '1000000002',
    fechaNacimiento: '1992-09-30',
    genero: 'MASCULINO',
    direccionFacturacion: 'Carrera 7 # 12-34, Pereira',
    numeroTarjeta: '4000000000000002',
    titularTarjeta: 'Andrés Gómez',
  },
];

/** Cliente que compra la reserva de la cancelación sembrada. */
export const CLIENTE_COMPRADOR_DEMO = 'andres.demo';

/**
 * Compradores generados, uno por reserva (`comprador001.demo`…), con datos
 * únicos y tarjeta propia. No incluye a los clientes fijos.
 */
export function compradoresDemo(
  reservas: readonly ReservaDemo[] = reservasDemo(),
): ClienteDemo[] {
  const usuarios = [...new Set(reservas.map((r) => r.comprador))].filter(
    (u) => !CLIENTES_DEMO.some((c) => c.usuario === u),
  );
  return usuarios.map((usuario) => {
    const n = Number(usuario.slice('comprador'.length, 'comprador'.length + 3));
    return {
      usuario,
      correo: `${usuario}${DOMINIO_DEMO}`,
      nombres: 'Comprador',
      apellidos: `Demo ${String(n).padStart(3, '0')}`,
      dni: String(2_000_000_000 + n),
      fechaNacimiento: '1990-06-15',
      genero: n % 2 === 0 ? 'FEMENINO' : 'MASCULINO',
      direccionFacturacion: 'Calle 1 # 2-3, Pereira',
      numeroTarjeta: String(4_100_000_000_000_000 + n),
      titularTarjeta: `Comprador Demo ${String(n).padStart(3, '0')}`,
    };
  });
}

/** Lugar de nacimiento de los clientes de prueba. */
export const LUGAR_DEMO = {
  pais: 'CO',
  departamento: '66',
  municipio: '66001',
} as const;
