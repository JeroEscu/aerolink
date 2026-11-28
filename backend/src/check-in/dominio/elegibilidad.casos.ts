/**
 * TABLA DE CASOS de la elegibilidad del check-in (CK2, CK7). Datos puros: la
 * salida es un instante ISO fijo y `ahora` se da como milisegundos respecto de
 * la salida (negativo = antes de la salida), para que no dependa de la fecha de
 * hoy. La salida es 10:00 en Bogotá.
 */
export const SALIDA_CASOS = '2026-12-10T15:00:00.000Z';
const H = 3_600_000;

export interface CasoElegibilidad {
  nombre: string;
  compra: {
    estadoReserva: string;
    pagada: boolean;
    estadoVuelo: string;
    tipoVuelo: string;
    todosHechos?: boolean;
  };
  /** `ahora` = salida + este valor, en milisegundos. */
  ahoraRespectoDeSalida: number;
  estado: string;
}

const PAGADA = {
  estadoReserva: 'PAGADA',
  pagada: true,
  estadoVuelo: 'PROGRAMADO',
};

export const CASOS_ELEGIBILIDAD: CasoElegibilidad[] = [
  // Extremos de la ventana nacional: [salida - 24 h, salida - 1 h].
  {
    nombre: 'nacional: un milisegundo antes de abrir',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL' },
    ahoraRespectoDeSalida: -24 * H - 1,
    estado: 'NO_HABILITADO',
  },
  {
    nombre: 'nacional: 24 h exactas (abre, incluido)',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL' },
    ahoraRespectoDeSalida: -24 * H,
    estado: 'DISPONIBLE',
  },
  {
    nombre: 'nacional: 1 h exacta (cierra, incluido)',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL' },
    ahoraRespectoDeSalida: -1 * H,
    estado: 'DISPONIBLE',
  },
  {
    nombre: 'nacional: un milisegundo después de cerrar',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL' },
    ahoraRespectoDeSalida: -1 * H + 1,
    estado: 'CERRADO',
  },
  // Extremos de la ventana internacional: [salida - 24 h, salida - 3 h].
  {
    nombre: 'internacional: 24 h exactas (abre, incluido)',
    compra: { ...PAGADA, tipoVuelo: 'INTERNACIONAL' },
    ahoraRespectoDeSalida: -24 * H,
    estado: 'DISPONIBLE',
  },
  {
    nombre: 'internacional: 3 h exactas (cierra, incluido)',
    compra: { ...PAGADA, tipoVuelo: 'INTERNACIONAL' },
    ahoraRespectoDeSalida: -3 * H,
    estado: 'DISPONIBLE',
  },
  {
    nombre: 'internacional: un milisegundo después de cerrar',
    compra: { ...PAGADA, tipoVuelo: 'INTERNACIONAL' },
    ahoraRespectoDeSalida: -3 * H + 1,
    estado: 'CERRADO',
  },
  {
    nombre: 'internacional: 2 h antes ya cerró (en nacional seguiría abierto)',
    compra: { ...PAGADA, tipoVuelo: 'INTERNACIONAL' },
    ahoraRespectoDeSalida: -2 * H,
    estado: 'CERRADO',
  },
  {
    nombre: 'vuelo PROGRAMADO cuya salida ya pasó: cerrado',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL' },
    ahoraRespectoDeSalida: 5 * H,
    estado: 'CERRADO',
  },
  // Motivos de CK2.
  {
    nombre: 'RESERVADA: sin pagar',
    compra: {
      estadoReserva: 'RESERVADA',
      pagada: false,
      estadoVuelo: 'PROGRAMADO',
      tipoVuelo: 'NACIONAL',
    },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'SIN_PAGAR',
  },
  {
    nombre: 'VENCIDA: sin pagar',
    compra: {
      estadoReserva: 'VENCIDA',
      pagada: false,
      estadoVuelo: 'PROGRAMADO',
      tipoVuelo: 'NACIONAL',
    },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'SIN_PAGAR',
  },
  {
    nombre: 'CANCELADA sin haberse pagado: reserva cancelada',
    compra: {
      estadoReserva: 'CANCELADA',
      pagada: false,
      estadoVuelo: 'PROGRAMADO',
      tipoVuelo: 'NACIONAL',
    },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'RESERVA_CANCELADA',
  },
  {
    nombre: 'CANCELADA después de pagada: compra cancelada',
    compra: {
      estadoReserva: 'CANCELADA',
      pagada: true,
      estadoVuelo: 'PROGRAMADO',
      tipoVuelo: 'NACIONAL',
    },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'COMPRA_CANCELADA',
  },
  {
    nombre: 'vuelo CANCELADO (E11), dentro de lo que sería la ventana',
    compra: {
      estadoReserva: 'PAGADA',
      pagada: true,
      estadoVuelo: 'CANCELADO',
      tipoVuelo: 'NACIONAL',
    },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'VUELO_CANCELADO',
  },
  {
    nombre: 'vuelo REALIZADO: cerrado',
    compra: {
      estadoReserva: 'PAGADA',
      pagada: true,
      estadoVuelo: 'REALIZADO',
      tipoVuelo: 'NACIONAL',
    },
    ahoraRespectoDeSalida: 2 * H,
    estado: 'CERRADO',
  },
  // COMPLETO.
  {
    nombre: 'todos hechos dentro de la ventana: COMPLETO',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL', todosHechos: true },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'COMPLETO',
  },
  {
    nombre: 'todos hechos, ventana cerrada: se ve CERRADO',
    compra: { ...PAGADA, tipoVuelo: 'NACIONAL', todosHechos: true },
    ahoraRespectoDeSalida: -30 * 60_000,
    estado: 'CERRADO',
  },
  {
    nombre: 'todos hechos pero la compra se canceló: COMPRA_CANCELADA',
    compra: {
      estadoReserva: 'CANCELADA',
      pagada: true,
      estadoVuelo: 'PROGRAMADO',
      tipoVuelo: 'NACIONAL',
      todosHechos: true,
    },
    ahoraRespectoDeSalida: -10 * H,
    estado: 'COMPRA_CANCELADA',
  },
];
