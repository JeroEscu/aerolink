import { DateTime } from 'luxon';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { aInstante } from '../vuelos/dominio/hora-vuelo';

/**
 * Datos de `seed:demo` (T5, plan §8). Tabla pura: sin base de datos ni reloj
 * propio; las salidas se calculan con `salidaDemo` a partir de «ahora».
 */

/**
 * Imágenes de muestra propias, en `backend/semillas/imagenes/`. `vuelo1.jpg` es la
 * genérica y no se sube como propia: los vuelos sin imagen usan la de su destino.
 */
export const IMAGENES_DEMO = ['vuelo2.jpg', 'vuelo3.jpg'] as const;
export type ImagenDemo = (typeof IMAGENES_DEMO)[number];

export interface PromocionDemo {
  porcentaje: number;
  activa: boolean;
}

export interface VueloDemo {
  /** Posición en la tabla (1 a 28); el orden de inserción fija el código. */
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
   * Cancelación por fuerza mayor ya sembrada (011, 020): una reserva PAGADA de
   * este vuelo y la noticia CANCELACION. La reserva queda resuelta por el
   * comprador (reubicada, con su reserva derivada), pendiente de solución o
   * reembolsada automáticamente. Solo en vuelos CANCELADO.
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

/**
 * Cómo queda la reserva afectada (020): `REUBICADA` la resolvió su comprador
 * (E6); `PENDIENTE` espera su elección, con el plazo todavía lejos (E6);
 * `REEMBOLSADA_AUTOMATICA` se reembolsó sin ventana al cancelar (E7).
 */
export type CancelacionSembradaDemo = {
  /** Motivo que lleva la noticia CANCELACION. */
  motivo: string;
  /** Clases de los tiquetes de la reserva afectada. */
  tiquetes: Clase[];
} & (
  | {
      solucion: 'REUBICADA';
      /** Número (de la tabla) del vuelo al que se reubicaron. */
      numeroVueloNuevo: number;
    }
  | { solucion: 'PENDIENTE' | 'REEMBOLSADA_AUTOMATICA' }
);

/**
 * Instante de la noticia CANCELACION sembrada: un minuto antes de «ahora». La
 * `fecha` de las resoluciones y de los REINTEGRO automáticos es la misma, igual
 * que en la transacción real (la 019 reconoce así el reembolso sin ventana).
 */
export function fechaCancelacionDemo(ahora: Date): Date {
  return new Date(ahora.getTime() - 60_000);
}

const programado = EstadoVuelo.PROGRAMADO;

/** Minutos hasta la salida del vuelo con el check-in abierto: 20 h (022, CL3). */
const MINUTOS_CHECKIN_ABIERTO_DEMO = 20 * 60;

/**
 * Orden de inserción: el inicio (P8) muestra los vuelos 19 a 24, porque el 25
 * queda agotado y no sale (O6); el 26 sale en minutos y U2 lo oculta.
 */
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
      solucion: 'REUBICADA',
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
  {
    // Z3: sale en 50 minutos (compra de un vuelo que sale en menos de 1 h). U2 lo
    // oculta de la búsqueda y del inicio, así que no entra a los destacados.
    numero: 26,
    origen: 'Cali',
    destino: 'Bogotá',
    enMinutos: 50,
    estado: programado,
    costoEconomica: 155_000,
    costoPrimera: 330_000,
    promociones: [],
  },
  {
    // 020, E6: cancelado con el plazo para elegir todavía lejos (la salida menos
    // 1 h): la reserva sembrada espera la solución de su comprador. El vuelo 1
    // (misma ruta) es su candidato para reprogramar.
    numero: 27,
    origen: 'Pereira',
    destino: 'Bogotá',
    dia: 4,
    hora: '10:30',
    estado: EstadoVuelo.CANCELADO,
    costoEconomica: 165_000,
    costoPrimera: 345_000,
    promociones: [],
    cancelacionSembrada: {
      motivo: 'Huelga o paro del personal',
      tiquetes: [Clase.ECONOMICA, Clase.ECONOMICA, Clase.ECONOMICA],
      solucion: 'PENDIENTE',
    },
  },
  {
    // 020, E7: se canceló cuando ya no había tiempo para elegir (sale en menos
    // de 1 h), así que el reembolso fue inmediato y automático, sin ventana.
    numero: 28,
    origen: 'Santa Marta',
    destino: 'Bogotá',
    enMinutos: 30,
    estado: EstadoVuelo.CANCELADO,
    costoEconomica: 205_000,
    costoPrimera: 440_000,
    promociones: [],
    cancelacionSembrada: {
      motivo: 'Emergencia en la pista',
      tiquetes: [Clase.ECONOMICA, Clase.ECONOMICA],
      solucion: 'REEMBOLSADA_AUTOMATICA',
    },
  },
  {
    // 022, CL3: sale en 3 días; el check-in aún no está habilitado (abre 24 h antes).
    numero: 29,
    origen: 'Cali',
    destino: 'Medellín',
    dia: 3,
    hora: '09:00',
    estado: programado,
    costoEconomica: 170_000,
    costoPrimera: 360_000,
    promociones: [],
  },
  {
    // 022, CL3: sale en 20 h (check-in abierto) con una compra pagada de 3 viajeros.
    numero: 30,
    origen: 'Bogotá',
    destino: 'Cartagena',
    enMinutos: MINUTOS_CHECKIN_ABIERTO_DEMO,
    estado: programado,
    costoEconomica: 190_000,
    costoPrimera: 400_000,
    promociones: [],
    reservasExtra: [
      {
        estado: 'PAGADA',
        tiquetes: [
          { clase: Clase.ECONOMICA },
          { clase: Clase.ECONOMICA },
          { clase: Clase.ECONOMICA },
        ],
      },
    ],
  },
  {
    // 022, CL3: sale en 40 min; el check-in ya cerró (cierra 1 h antes en nacionales).
    numero: 31,
    origen: 'Medellín',
    destino: 'Cali',
    enMinutos: 40,
    estado: programado,
    costoEconomica: 175_000,
    costoPrimera: 365_000,
    promociones: [],
  },
];

/** Vuelo del check-in abierto (022, CL3) y el de su compra de 3 viajeros. */
export const VUELO_CHECKIN_ABIERTO_DEMO = 30;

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
  /** Un registro de `viajero` por tiquete (B2); la reserva derivada reutiliza el de su origen. */
  numeroViajero: number;
  tipoDocumento: TipoDocumentoDemo;
  documento: string;
  menor: boolean;
  /** El viajero es el propio comprador: lleva su documento y su `id_cliente` (B2). */
  esComprador: boolean;
}

export type TipoDocumentoDemo =
  'CEDULA_CIUDADANIA' | 'TARJETA_IDENTIDAD' | 'OTRO';

export type EstadoReservaDemo =
  'PAGADA' | 'RESERVADA' | 'VENCIDA' | 'EN_CARRITO';

/** Una reserva de la semilla. */
export interface ReservaDemo {
  numeroVuelo: number;
  estado: EstadoReservaDemo;
  /** Usuario del cliente comprador (uno por reserva, salvo la reserva derivada y las de Laura). */
  comprador: string;
  tiquetes: TiqueteSembradoDemo[];
  /** Reserva derivada (011): posición, en la lista, de su reserva de origen. */
  indiceOrigen?: number;
  /** Reserva de origen cuyos tiquetes se reubicaron: todos van al mismo vuelo. */
  reubicadaAVuelo?: number;
  /**
   * Reserva reembolsada sola al cancelar el vuelo sin ventana (020, E7):
   * resolución REINTEGRAR automática y un REINTEGRO por tiquete.
   */
  reembolsadaAutomatica?: boolean;
  /**
   * RESERVADA o VENCIDA: minutos desde su creación (por defecto, 60). El
   * vencimiento sale de J6: 24 h desde la creación o el cierre de ventas, lo
   * que ocurra primero.
   */
  creadaHaceMinutos?: number;
  /** EN_CARRITO: clase y cantidad del ítem, sin tiquetes ni código (N5). */
  clase?: Clase;
  cantidadPasajeros?: number;
}

/**
 * La compra pagada de 3 viajeros del vuelo con el check-in abierto (022, CL3),
 * para imprimir su documento y el de cada viajero; el código de reserva lo
 * asigna la base al sembrar.
 */
export function compraCheckInDemo(
  reservas: readonly ReservaDemo[] = reservasDemo(),
): ReservaDemo {
  const compra = reservas.find(
    (r) =>
      r.numeroVuelo === VUELO_CHECKIN_ABIERTO_DEMO && r.estado === 'PAGADA',
  );
  if (!compra) {
    throw new Error('La semilla no tiene la compra del check-in abierto.');
  }
  return compra;
}

/** Usuario del comprador número `n` (1, 2, 3…): `comprador001.demo`. */
export const usuarioComprador = (n: number): string =>
  `comprador${String(n).padStart(3, '0')}.demo`;

/** Documento de viajero de la semilla: `DEMO000001`, `DEMO000002`… */
export const documentoDemo = (n: number): string =>
  `DEMO${String(n).padStart(6, '0')}`;

/**
 * Reparte las ventas y las reservas de cada vuelo (011): un comprador por
 * reserva (RF-20: nadie pasa de 5 tiquetes en un vuelo), un viajero por tiquete
 * (B2) y ningún menor sin un adulto en su reserva (RF-27). Los documentos y
 * compradores se numeran en el orden de la lista. Cada cancelación sembrada
 * agrega la reserva afectada (comprador `CLIENTE_COMPRADOR_DEMO`): la reubicada
 * lleva además su reserva derivada en el vuelo nuevo, con los mismos viajeros;
 * la pendiente y la reembolsada automática no tienen derivada. Al final van las reservas
 * de `laura.demo` (Z3).
 */
export function reservasDemo(
  vuelos: readonly VueloDemo[] = VUELOS_DEMO,
): ReservaDemo[] {
  const reservas: ReservaDemo[] = [];
  let compradores = 0;
  let viajeros = 0;
  let documentos = 0;
  const tiquetesDe = (clases: TiqueteExtraDemo[]): TiqueteSembradoDemo[] =>
    clases.map((t) => {
      viajeros += 1;
      documentos += 1;
      return {
        clase: t.clase,
        numeroViajero: viajeros,
        tipoDocumento: 'OTRO',
        documento: documentoDemo(documentos),
        menor: t.menor ?? false,
        esComprador: false,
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
      };
      if (c.solucion === 'REEMBOLSADA_AUTOMATICA') {
        origen.reembolsadaAutomatica = true;
      }
      reservas.push(origen);
      if (c.solucion === 'REUBICADA') {
        origen.reubicadaAVuelo = c.numeroVueloNuevo;
        reservas.push({
          numeroVuelo: c.numeroVueloNuevo,
          estado: 'PAGADA',
          comprador: CLIENTE_COMPRADOR_DEMO,
          tiquetes: origen.tiquetes.map((t) => ({ ...t })),
          indiceOrigen: reservas.length - 1,
        });
      }
    }
  }

  // Z3: las reservas de laura.demo. El primer viajero de cada una es ella (B2).
  const laura = (clase: Clase): TiqueteSembradoDemo => {
    viajeros += 1;
    return {
      clase,
      numeroViajero: viajeros,
      tipoDocumento: LAURA.tipoDocumento,
      documento: LAURA.dni,
      menor: false,
      esComprador: true,
    };
  };
  for (const caso of CASOS_LAURA) {
    const [primero, ...resto] = caso.clases;
    reservas.push({
      numeroVuelo: caso.numeroVuelo,
      estado: caso.estado,
      comprador: LAURA.usuario,
      tiquetes:
        caso.estado === 'EN_CARRITO'
          ? []
          : [laura(primero), ...tiquetesDe(resto.map((clase) => ({ clase })))],
      creadaHaceMinutos: caso.creadaHaceMinutos,
      ...(caso.estado === 'EN_CARRITO'
        ? { clase: primero, cantidadPasajeros: caso.clases.length }
        : {}),
    });
  }
  // Recomendaciones (026): las compras de sofia.demo en el mismo vuelo ya salido. Un
  // documento no se repite en un vuelo (J4): en la primera viaja ella (B2) y en la segunda
  // viaja otra persona.
  for (let i = 0; i < ACTIVIDAD_RECOMENDACIONES_DEMO.comprasDelCliente; i++) {
    let tiquetes: TiqueteSembradoDemo[];
    if (i === 0) {
      viajeros += 1;
      tiquetes = [
        {
          clase: Clase.ECONOMICA,
          numeroViajero: viajeros,
          tipoDocumento: SOFIA.tipoDocumento,
          documento: SOFIA.dni,
          menor: false,
          esComprador: true,
        },
      ];
    } else {
      tiquetes = tiquetesDe([{ clase: Clase.ECONOMICA }]);
    }
    reservas.push({
      numeroVuelo: ACTIVIDAD_RECOMENDACIONES_DEMO.numeroVueloCompras,
      estado: 'PAGADA',
      comprador: SOFIA.usuario,
      tiquetes,
    });
  }
  return reservas;
}

/** Z3 (clarificación 13): las reservas de `laura.demo`, en el orden en que se siembran. */
const CASOS_LAURA: readonly {
  caso: string;
  numeroVuelo: number;
  estado: EstadoReservaDemo;
  clases: Clase[];
  creadaHaceMinutos?: number;
}[] = [
  {
    caso: 'Vence en pocos minutos',
    numeroVuelo: 20,
    estado: 'RESERVADA',
    clases: [Clase.ECONOMICA],
    // Creada hace 24 h menos 15 min: vence en 15 minutos (J6).
    creadaHaceMinutos: 24 * 60 - 15,
  },
  {
    caso: 'Ya vencida',
    numeroVuelo: 6,
    estado: 'VENCIDA',
    clases: [Clase.ECONOMICA, Clase.ECONOMICA],
    // Creada hace 3 días; venció 24 h después.
    creadaHaceMinutos: 3 * 24 * 60,
  },
  {
    caso: 'Vuelo que sale en menos de 1 h',
    numeroVuelo: 26,
    estado: 'PAGADA',
    clases: [Clase.ECONOMICA],
  },
  {
    caso: 'Compra cancelable',
    numeroVuelo: 17,
    estado: 'PAGADA',
    clases: [Clase.ECONOMICA, Clase.ECONOMICA],
  },
  {
    caso: 'Vuelo realizado',
    numeroVuelo: 2,
    estado: 'PAGADA',
    clases: [Clase.PRIMERA],
  },
  {
    caso: 'Carrito con un vuelo sin cupo',
    numeroVuelo: 25,
    estado: 'EN_CARRITO',
    clases: [Clase.ECONOMICA],
  },
];

/** Una tarjeta de un cliente de prueba (clarificaciones 12 y 13). */
export interface TarjetaDemo {
  tipo: 'CREDITO' | 'DEBITO';
  numero: string;
  titular: string;
  /** VENCIDA: último día del mes anterior, en la fecha de Colombia. */
  vencimiento: 'VIGENTE' | 'VENCIDA';
  /** Con RECARGA inicial (`RECARGA_INICIAL_DEMO`); la vencida no tiene movimientos. */
  recarga: boolean;
}

export interface ClienteDemo {
  usuario: string;
  correo: string;
  nombres: string;
  apellidos: string;
  tipoDocumento: 'CEDULA_CIUDADANIA' | 'TARJETA_IDENTIDAD';
  dni: string;
  /** `AAAA-MM-DD`; si `cumpleHoy` está, se calcula con `fechaNacimientoDemo`. */
  fechaNacimiento: string;
  /** Años cumplidos hoy en Colombia (cliente menor de edad, Z3). */
  cumpleHoy?: number;
  genero: 'FEMENINO' | 'MASCULINO';
  direccionFacturacion: string;
  tarjetas: TarjetaDemo[];
}

/** RECARGA inicial de cada tarjeta vigente (clarificación 12). */
export const RECARGA_INICIAL_DEMO = 50_000_000;

/** Días atrás en que se sembró la RECARGA (antes que cualquier PAGO). */
export const DIAS_RECARGA_DEMO = 10;

/** Vencimiento de las tarjetas vigentes (X10: último día del mes). */
export const VENCIMIENTO_VIGENTE_DEMO = '2032-12-31';

/** Dominio de los correos de prueba (T5, BD-5): el seed solo borra clientes con él. */
export const DOMINIO_DEMO = '@example.test';

const ZONA_COLOMBIA = 'America/Bogota';

/**
 * Fecha de nacimiento de un cliente: la fija, o los años que debe tener hoy en
 * Colombia (`cumpleHoy`: cumple años exactamente hoy).
 */
export function fechaNacimientoDemo(cliente: ClienteDemo, ahora: Date): string {
  if (cliente.cumpleHoy === undefined) {
    return cliente.fechaNacimiento;
  }
  return DateTime.fromJSDate(ahora, { zone: ZONA_COLOMBIA })
    .startOf('day')
    .minus({ years: cliente.cumpleHoy })
    .toFormat('yyyy-MM-dd');
}

/**
 * Vencimiento de una tarjeta: el fijo de las vigentes o, para la vencida, el
 * último día del mes anterior en la fecha de Colombia.
 */
export function vencimientoTarjetaDemo(
  tarjeta: TarjetaDemo,
  ahora: Date,
): string {
  if (tarjeta.vencimiento === 'VIGENTE') {
    return VENCIMIENTO_VIGENTE_DEMO;
  }
  return DateTime.fromJSDate(ahora, { zone: ZONA_COLOMBIA })
    .startOf('month')
    .minus({ days: 1 })
    .toFormat('yyyy-MM-dd');
}

const tarjetaVigente = (numero: string, titular: string): TarjetaDemo => ({
  tipo: 'CREDITO',
  numero,
  titular,
  vencimiento: 'VIGENTE',
  recarga: true,
});

/**
 * Clientes fijos: `camila.demo` queda libre para mostrar las búsquedas
 * guardadas, `andres.demo` compra la reserva de la cancelación sembrada y
 * `laura.demo` y `mateo.demo` son los de Z3. El resto de los compradores (uno
 * por reserva) se generan con `compradoresDemo`. Lugar de nacimiento:
 * Colombia, Risaralda, Pereira.
 */
export const CLIENTES_DEMO: readonly ClienteDemo[] = [
  {
    usuario: 'camila.demo',
    correo: `camila.demo${DOMINIO_DEMO}`,
    nombres: 'Camila',
    apellidos: 'Rojas Demo',
    tipoDocumento: 'CEDULA_CIUDADANIA',
    dni: '1000000001',
    fechaNacimiento: '1995-04-12',
    genero: 'FEMENINO',
    direccionFacturacion: 'Calle 10 # 5-20, Pereira',
    tarjetas: [tarjetaVigente('4000000000000001', 'Camila Rojas')],
  },
  {
    usuario: 'andres.demo',
    correo: `andres.demo${DOMINIO_DEMO}`,
    nombres: 'Andrés',
    apellidos: 'Gómez Demo',
    tipoDocumento: 'CEDULA_CIUDADANIA',
    dni: '1000000002',
    fechaNacimiento: '1992-09-30',
    genero: 'MASCULINO',
    direccionFacturacion: 'Carrera 7 # 12-34, Pereira',
    tarjetas: [tarjetaVigente('4000000000000002', 'Andrés Gómez')],
  },
  {
    // Adulta con todo Z3: dos tarjetas (una con saldo y una vencida sin
    // movimientos), reservas, compras y un carrito.
    usuario: 'laura.demo',
    correo: `laura.demo${DOMINIO_DEMO}`,
    nombres: 'Laura',
    apellidos: 'Vargas Demo',
    tipoDocumento: 'CEDULA_CIUDADANIA',
    dni: '1000000003',
    fechaNacimiento: '1994-03-08',
    genero: 'FEMENINO',
    direccionFacturacion: 'Avenida 3 # 8-15, Pereira',
    tarjetas: [
      tarjetaVigente('4000000000000003', 'Laura Vargas'),
      {
        tipo: 'DEBITO',
        numero: '5000000000000004',
        titular: 'Laura Vargas',
        vencimiento: 'VENCIDA',
        recarga: false,
      },
    ],
  },
  {
    // Menor de edad: cumple 15 años hoy; sin tarjetas (016, O4: no puede registrarlas).
    usuario: 'mateo.demo',
    correo: `mateo.demo${DOMINIO_DEMO}`,
    nombres: 'Mateo',
    apellidos: 'Vargas Demo',
    tipoDocumento: 'TARJETA_IDENTIDAD',
    dni: '1000000005',
    fechaNacimiento: '2011-01-01',
    cumpleHoy: 15,
    genero: 'MASCULINO',
    direccionFacturacion: 'Avenida 3 # 8-15, Pereira',
    tarjetas: [],
  },
  {
    // Recomendaciones (026): dos compras de hace más de 7 días en un vuelo ya
    // salido, tres búsquedas y 48 h sin actividad; ver `ACTIVIDAD_RECOMENDACIONES_DEMO`.
    usuario: 'sofia.demo',
    correo: `sofia.demo${DOMINIO_DEMO}`,
    nombres: 'Sofía',
    apellidos: 'Herrera Demo',
    tipoDocumento: 'CEDULA_CIUDADANIA',
    dni: '1000000006',
    fechaNacimiento: '1993-11-02',
    genero: 'FEMENINO',
    direccionFacturacion: 'Carrera 5 # 14-22, Pereira',
    tarjetas: [tarjetaVigente('4000000000000006', 'Sofía Herrera')],
  },
];

/** Cliente que compra la reserva de la cancelación sembrada. */
export const CLIENTE_COMPRADOR_DEMO = 'andres.demo';

/** `laura.demo`, dueña de los casos de Z3. */
export const LAURA = CLIENTES_DEMO[2];

/** Cliente de demostración de las recomendaciones (026, RV16). */
export const CLIENTE_RECOMENDACIONES_DEMO = 'sofia.demo';
const SOFIA = CLIENTES_DEMO[4];

/**
 * Actividad de `sofia.demo` para que la tarea le calcule y le envíe el correo
 * (026, plan §8): dos compras PAGADAS en el vuelo 2 (ya salido, así su ruta no
 * queda excluida) con `fecha_pago` de hace más de 7 días, tres búsquedas de los
 * últimos 90 días y 48 h sin actividad. Los destinos tienen vuelos programados
 * en la semilla.
 */
export const ACTIVIDAD_RECOMENDACIONES_DEMO = {
  /** Vuelo de las dos compras (Bogotá → Cali, REALIZADO). */
  numeroVueloCompras: 2,
  comprasDelCliente: 2,
  /** Días atrás de la `fecha_pago` de las compras (P8a pide más de 7). */
  diasDesdeCompras: 8,
  /** Horas desde su última actividad (RC4 pide más de 24). */
  horasSinActividad: 48,
  busquedas: [
    { origen: 'Pereira', destino: 'Cartagena', haceDias: 3 },
    { origen: 'Pereira', destino: 'Madrid', haceDias: 10 },
    { origen: 'Cali', destino: 'Medellín', haceDias: 30 },
  ],
} as const;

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
      tipoDocumento: 'CEDULA_CIUDADANIA',
      dni: String(2_000_000_000 + n),
      fechaNacimiento: '1990-06-15',
      genero: n % 2 === 0 ? 'FEMENINO' : 'MASCULINO',
      direccionFacturacion: 'Calle 1 # 2-3, Pereira',
      tarjetas: [
        tarjetaVigente(
          String(4_100_000_000_000_000 + n),
          `Comprador Demo ${String(n).padStart(3, '0')}`,
        ),
      ],
    };
  });
}

/** Lugar de nacimiento de los clientes de prueba. */
export const LUGAR_DEMO = {
  pais: 'CO',
  departamento: '66',
  municipio: '66001',
} as const;

/**
 * Administrador de demostración (024, D2): responde los mensajes de `camila.demo`.
 * `seed:demo` lo crea solo si no existe y no lo borra al repetir la semilla.
 */
export const ADMIN_DEMO = {
  usuario: 'admin.demo',
  correo: `admin.demo${DOMINIO_DEMO}`,
  nombres: 'Daniela',
  apellidos: 'Administradora Demo',
  tipoDocumento: 'CEDULA_CIUDADANIA',
  dni: '1000000900',
  fechaNacimiento: '1985-03-15',
  genero: 'FEMENINO',
} as const;

/** Un mensaje del muro de `camila.demo`; `respuesta` es la del administrador, ya vista. */
export interface MensajeDemo {
  contenido: string;
  /** Horas atrás en que lo escribió el cliente. */
  haceHoras: number;
  respuesta?: { contenido: string; haceHoras: number; vistaHaceHoras: number };
}

/** Dueña del muro de demostración. */
export const CLIENTE_MENSAJES_DEMO = 'camila.demo';

/** Un mensaje respondido de hace 2 días (con su respuesta vista) y uno PENDIENTE de hace 3 horas (CL3). */
export const MENSAJES_DEMO: readonly MensajeDemo[] = [
  {
    contenido:
      'Hola, quiero saber si puedo cambiar la silla de mi vuelo a Cartagena por una de ventana.',
    haceHoras: 48,
    respuesta: {
      contenido:
        'Hola Camila, claro que sí. Desde el check-in puedes cambiar la silla por otra disponible, hasta 1 hora antes de la salida.',
      haceHoras: 47,
      vistaHaceHoras: 46,
    },
  },
  {
    contenido:
      'Buenas tardes, ¿hasta cuándo puedo cancelar una reserva que todavía no he pagado?',
    haceHoras: 3,
  },
];
