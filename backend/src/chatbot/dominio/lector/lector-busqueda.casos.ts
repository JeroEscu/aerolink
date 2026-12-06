import { Clase } from '../../../common/enums/clase.enum';
import { TipoVuelo } from '../../../common/enums/tipo-vuelo.enum';

/**
 * Lo que se espera de una frase, en forma plana. `fechas` es un día
 * (`AAAA-MM-DD`), un rango (`AAAA-MM-DD..AAAA-MM-DD`) o el motivo por el que
 * la fecha no sirve (`PASADA`, `HORIZONTE`, `FORMATO`).
 */
export interface EsperadoLectura {
  busca: boolean;
  origen?: string;
  destino?: string;
  fechas?: string;
  horaDesde?: string;
  horaHasta?: string;
  precioMinimo?: number;
  precioMaximo?: number;
  duracionMaxima?: number;
  codigo?: number;
  clase?: Clase;
  tipo?: TipoVuelo;
  barato?: true;
  idaYVuelta?: true;
}

export interface CasoLectura extends EsperadoLectura {
  texto: string;
  /** Por defecto, el jueves 10/12/2026 a las 10:00 en Colombia. */
  ahora?: Date;
}

/** Jueves 10/12/2026, 10:00 en Colombia. */
export const AHORA_JUEVES = new Date('2026-12-10T15:00:00Z');
/** Domingo 29/11/2026, 10:00 en Colombia. */
export const AHORA_NOVIEMBRE = new Date('2026-11-29T15:00:00Z');
/** Sábado 12/12/2026, 10:00 en Colombia. */
export const AHORA_SABADO = new Date('2026-12-12T15:00:00Z');
/** Domingo 13/12/2026, 10:00 en Colombia. */
export const AHORA_DOMINGO = new Date('2026-12-13T15:00:00Z');

export const CIUDADES_CASOS = [
  'Pereira',
  'Madrid',
  'Bogotá',
  'Cali',
  'Medellín',
  'San Andrés',
  'Santa Marta',
  'Nueva York',
  'Buenos Aires',
  'San José del Guaviare',
  'Santa Fe de Antioquia',
  'La Jagua de Ibirico',
];

const PEREIRA_MADRID = { busca: true, origen: 'Pereira', destino: 'Madrid' };

/** Intención (spec 4.2). */
export const CASOS_INTENCION: CasoLectura[] = [
  { texto: 'quiero vuelos a Madrid', busca: true, destino: 'Madrid' },
  { texto: 'Pereira a Madrid', ...PEREIRA_MADRID },
  {
    texto: 'tiquetes para Cali mañana',
    busca: true,
    destino: 'Cali',
    fechas: '2026-12-11',
  },
  { texto: '¿cómo compro tiquetes?', busca: false },
  { texto: 'busco', busca: false },
  { texto: 'quiero viajar', busca: false },
  { texto: 'quiero vuelos a Narnia', busca: false },
  { texto: 'a Madrid', busca: true, destino: 'Madrid' },
  { texto: 'desde Pereira', busca: true, origen: 'Pereira' },
  { texto: 'Madrid', busca: false },
  { texto: 'Pereira', busca: false },
  { texto: '#1239', busca: true, codigo: 1239 },
  { texto: 'código 1239', busca: true, codigo: 1239 },
  { texto: 'hola', busca: false },
  { texto: 'ida y vuelta', busca: false, idaYVuelta: true },
  { texto: 'vuelos', busca: false },
  { texto: 'muéstrame boletos a Bogotá', busca: true, destino: 'Bogotá' },
  { texto: '¿hay pasajes disponibles a Cali?', busca: true, destino: 'Cali' },
  {
    texto: 'necesito itinerarios de Cali a Bogotá',
    busca: true,
    origen: 'Cali',
    destino: 'Bogotá',
  },
  { texto: 'cotizar vuelos nacionales', busca: true, tipo: TipoVuelo.NACIONAL },
  { texto: 'VUELOS A BOGOTÁ', busca: true, destino: 'Bogotá' },
  { texto: 'vuelos a bogota', busca: true, destino: 'Bogotá' },
];

/** Ruta (spec 4.3). */
export const CASOS_RUTA: CasoLectura[] = [
  { texto: 'de Pereira a Madrid', ...PEREIRA_MADRID },
  { texto: 'desde Pereira hasta Madrid', ...PEREIRA_MADRID },
  { texto: 'Pereira - Madrid', ...PEREIRA_MADRID },
  { texto: 'Pereira -> Madrid', ...PEREIRA_MADRID },
  { texto: 'a Madrid desde Pereira', ...PEREIRA_MADRID },
  { texto: 'vuelos que salen de Pereira', busca: true, origen: 'Pereira' },
  { texto: 'vuelos saliendo desde Cali', busca: true, origen: 'Cali' },
  { texto: 'vuelos para Madrid', busca: true, destino: 'Madrid' },
  { texto: 'quiero ir a Madrid', busca: true, destino: 'Madrid' },
  { texto: 'vuelos con destino a Madrid', busca: true, destino: 'Madrid' },
  { texto: 'rumbo a Madrid', busca: true, destino: 'Madrid' },
  { texto: 'vuelos de Pereira a Madrid y a Cali', ...PEREIRA_MADRID },
  {
    texto: 'de Pereira a Pereira',
    busca: true,
    origen: 'Pereira',
    destino: 'Pereira',
  },
  { texto: 'vuelos a MAD', busca: false },
  { texto: 'vuelos de PER a MAD', busca: false },
  { texto: 'vuelos a Narnia', busca: false },
  {
    texto: 'de Santa Marta a San Andrés',
    busca: true,
    origen: 'Santa Marta',
    destino: 'San Andrés',
  },
  {
    texto: 'vuelos de Santa Fe de Antioquia a Nueva York',
    busca: true,
    origen: 'Santa Fe de Antioquia',
    destino: 'Nueva York',
  },
  {
    texto: 'desde Bogotá a La Jagua de Ibirico',
    busca: true,
    origen: 'Bogotá',
    destino: 'La Jagua de Ibirico',
  },
  { texto: 'vuelos de Buenos Aires', busca: true, origen: 'Buenos Aires' },
  {
    texto: 'vuelos que salen de Pereira el viernes con destino a Madrid',
    ...PEREIRA_MADRID,
    fechas: '2026-12-11',
  },
];

/** Fechas y rangos (spec 4.4). */
export const CASOS_FECHAS: CasoLectura[] = [
  { texto: 'vuelos hoy', busca: true, fechas: '2026-12-10' },
  { texto: 'vuelos mañana', busca: true, fechas: '2026-12-11' },
  { texto: 'vuelos pasado mañana', busca: true, fechas: '2026-12-12' },
  { texto: 'vuelos el viernes', busca: true, fechas: '2026-12-11' },
  { texto: 'vuelos este viernes', busca: true, fechas: '2026-12-11' },
  { texto: 'vuelos el jueves', busca: true, fechas: '2026-12-10' },
  { texto: 'vuelos 12 de diciembre', busca: true, fechas: '2026-12-12' },
  { texto: 'vuelos 5 de diciembre', busca: true, fechas: '2027-12-05' },
  { texto: 'vuelos 5/1/27', busca: true, fechas: '2027-01-05' },
  { texto: 'vuelos 5/1/2027', busca: true, fechas: '2027-01-05' },
  {
    texto: 'vuelos del 12 al 15 de diciembre',
    busca: true,
    fechas: '2026-12-12..2026-12-15',
  },
  {
    texto: 'vuelos esta semana',
    busca: true,
    fechas: '2026-12-10..2026-12-13',
  },
  {
    texto: 'vuelos la próxima semana',
    busca: true,
    fechas: '2026-12-14..2026-12-20',
  },
  {
    texto: 'vuelos el fin de semana',
    busca: true,
    fechas: '2026-12-12..2026-12-13',
  },
  { texto: 'vuelos este finde', busca: true, fechas: '2026-12-12..2026-12-13' },
  { texto: 'vuelos el 1/12/2026', busca: true, fechas: 'PASADA' },
  { texto: 'vuelos el 11/12/2027', busca: true, fechas: 'HORIZONTE' },
  { texto: 'vuelos 31/02/2027', busca: true, fechas: 'FORMATO' },
  {
    texto: 'de Pereira a Madrid el 1/12/2026',
    busca: true,
    ...{ origen: 'Pereira', destino: 'Madrid' },
    fechas: 'PASADA',
  },
  {
    texto: 'vuelos del 1 al 15 de diciembre',
    busca: true,
    fechas: '2026-12-10..2026-12-15',
  },
  {
    texto: 'vuelos del 1 al 5 de diciembre',
    busca: true,
    fechas: '2027-12-01..2027-12-05',
  },
  { texto: 'vuelos del 1 al 5', busca: true, fechas: 'PASADA' },
  {
    texto: 'vuelos del 5 al 20 de diciembre de 2027',
    busca: true,
    fechas: 'HORIZONTE',
  },
  {
    texto: 'vuelos el fin de semana',
    ahora: AHORA_SABADO,
    busca: true,
    fechas: '2026-12-12..2026-12-13',
  },
  {
    texto: 'vuelos el fin de semana',
    ahora: AHORA_DOMINGO,
    busca: true,
    fechas: '2026-12-13',
  },
  {
    texto: 'vuelos esta semana',
    ahora: AHORA_DOMINGO,
    busca: true,
    fechas: '2026-12-13',
  },
  {
    texto: 'vuelos la próxima semana',
    ahora: AHORA_DOMINGO,
    busca: true,
    fechas: '2026-12-14..2026-12-20',
  },
];

/** Hora de salida y franjas (spec 4.5). */
export const CASOS_HORAS: CasoLectura[] = [
  {
    texto: 'vuelos de las 8 a las 11 de la mañana',
    busca: true,
    horaDesde: '08:00',
    horaHasta: '11:00',
  },
  {
    texto: 'vuelos desde las 3 hasta las 6',
    busca: true,
    horaDesde: '15:00',
    horaHasta: '18:00',
  },
  { texto: 'vuelos después de las 6', busca: true, horaDesde: '18:00' },
  { texto: 'vuelos a partir de las 6', busca: true, horaDesde: '18:00' },
  { texto: 'vuelos antes de las 10', busca: true, horaHasta: '10:00' },
  { texto: 'vuelos máximo a las 8 pm', busca: true, horaHasta: '20:00' },
  { texto: 'vuelos hasta las 8 pm', busca: true, horaHasta: '20:00' },
  {
    texto: 'vuelos en la madrugada',
    busca: true,
    horaDesde: '00:00',
    horaHasta: '05:59',
  },
  {
    texto: 'vuelos por la mañana',
    busca: true,
    horaDesde: '06:00',
    horaHasta: '11:59',
  },
  {
    texto: 'vuelos en la tarde',
    busca: true,
    horaDesde: '12:00',
    horaHasta: '18:59',
  },
  {
    texto: 'vuelos de noche',
    busca: true,
    horaDesde: '19:00',
    horaHasta: '23:59',
  },
  { texto: 'vuelos a partir de las 5 am', busca: true, horaDesde: '05:00' },
  {
    texto: 'vuelos después de las 9 de la noche',
    busca: true,
    horaDesde: '21:00',
  },
  { texto: 'vuelos después de las 3:30 pm', busca: true, horaDesde: '15:30' },
  { texto: 'vuelos después de las 12', busca: true, horaDesde: '12:00' },
  { texto: 'vuelos a las 8', busca: false },
  { texto: 'vuelos de 10 pm a 2 am', busca: false },
  { texto: 'vuelos de 8 a 11', busca: false },
];

/** Precio (spec 4.6). */
export const CASOS_PRECIO: CasoLectura[] = [
  { texto: 'vuelos menos de 500 mil', busca: true, precioMaximo: 500_000 },
  { texto: 'vuelos hasta $300.000', busca: true, precioMaximo: 300_000 },
  { texto: 'vuelos máximo 400k', busca: true, precioMaximo: 400_000 },
  {
    texto: 'vuelos que no pase de 1 millón',
    busca: true,
    precioMaximo: 1_000_000,
  },
  {
    texto: 'vuelos a Madrid por menos de 1.600.000',
    busca: true,
    destino: 'Madrid',
    precioMaximo: 1_600_000,
  },
  { texto: 'vuelos más de 200.000 pesos', busca: true, precioMinimo: 200_000 },
  { texto: 'vuelos desde $150.000', busca: true, precioMinimo: 150_000 },
  { texto: 'vuelos al menos 300 mil', busca: true, precioMinimo: 300_000 },
  {
    texto: 'vuelos entre 200k y 400k',
    busca: true,
    precioMinimo: 200_000,
    precioMaximo: 400_000,
  },
  {
    texto: 'vuelos de 300.000 a 600.000',
    busca: true,
    precioMinimo: 300_000,
    precioMaximo: 600_000,
  },
  {
    texto: 'vuelos entre 300 y 500 mil',
    busca: true,
    precioMinimo: 300_000,
    precioMaximo: 500_000,
  },
  {
    texto: 'vuelos entre 1,5 y 2 millones',
    busca: true,
    precioMinimo: 1_500_000,
    precioMaximo: 2_000_000,
  },
  {
    texto: 'vuelos de 1,5 a 2 millones',
    busca: true,
    precioMinimo: 1_500_000,
    precioMaximo: 2_000_000,
  },
  { texto: 'vuelos hasta 1,5 millones', busca: true, precioMaximo: 1_500_000 },
  { texto: 'vuelos hasta 1.5 millones', busca: true, precioMaximo: 1_500_000 },
  { texto: 'vuelos menos de 800000', busca: true, precioMaximo: 800_000 },
  { texto: 'vuelos menos de 500', busca: false },
  { texto: 'vuelos menos de 100 dólares', busca: false },
  { texto: 'vuelos hasta 100 usd', busca: false },
  { texto: 'vuelos a Madrid 500 mil', busca: true, destino: 'Madrid' },
  { texto: 'vuelos entre 600k y 200k', busca: false },
  { texto: 'vuelos baratos', busca: true, barato: true },
];

/** Clase, tipo, duración, código e ida y vuelta (spec 4.7). */
/** «próximo <día>»: ese día en la semana calendaria siguiente (lunes a domingo). */
const LUNES = new Date('2026-12-14T15:00:00Z');
export const CASOS_PROXIMO_DIA: CasoLectura[] = [
  { texto: 'vuelos el próximo lunes', busca: true, fechas: '2026-12-14' },
  { texto: 'vuelos el próximo viernes', busca: true, fechas: '2026-12-18' },
  { texto: 'vuelos el próximo jueves', busca: true, fechas: '2026-12-17' },
  { texto: 'vuelos el próximo domingo', busca: true, fechas: '2026-12-20' },
  {
    texto: 'vuelos el próximo viernes',
    ahora: AHORA_SABADO,
    busca: true,
    fechas: '2026-12-18',
  },
  {
    texto: 'vuelos el próximo viernes',
    ahora: AHORA_DOMINGO,
    busca: true,
    fechas: '2026-12-18',
  },
  {
    texto: 'vuelos el próximo lunes',
    ahora: AHORA_DOMINGO,
    busca: true,
    fechas: '2026-12-14',
  },
  {
    texto: 'vuelos el próximo viernes',
    ahora: LUNES,
    busca: true,
    fechas: '2026-12-25',
  },
  {
    texto: 'vuelos el próximo lunes',
    ahora: LUNES,
    busca: true,
    fechas: '2026-12-21',
  },
  {
    texto: 'vuelos este viernes',
    ahora: AHORA_SABADO,
    busca: true,
    fechas: '2026-12-18',
  },
  {
    texto: 'vuelos el viernes',
    ahora: AHORA_DOMINGO,
    busca: true,
    fechas: '2026-12-18',
  },
];

export const CASOS_FILTROS: CasoLectura[] = [
  { texto: 'vuelos en económica', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos turista', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos coach', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos básica', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos estándar', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos normal', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos sencilla', busca: true, clase: Clase.ECONOMICA },
  { texto: 'vuelos en primera', busca: true, clase: Clase.PRIMERA },
  { texto: 'vuelos primera clase', busca: true, clase: Clase.PRIMERA },
  { texto: 'vuelos first', busca: true, clase: Clase.PRIMERA },
  { texto: 'vuelos first class', busca: true, clase: Clase.PRIMERA },
  { texto: 'vuelos nacional', busca: true, tipo: TipoVuelo.NACIONAL },
  { texto: 'vuelos doméstico', busca: true, tipo: TipoVuelo.NACIONAL },
  { texto: 'vuelos interno', busca: true, tipo: TipoVuelo.NACIONAL },
  { texto: 'vuelos dentro del país', busca: true, tipo: TipoVuelo.NACIONAL },
  { texto: 'vuelos internacional', busca: true, tipo: TipoVuelo.INTERNACIONAL },
  { texto: 'vuelos al exterior', busca: true, tipo: TipoVuelo.INTERNACIONAL },
  {
    texto: 'vuelos fuera del país',
    busca: true,
    tipo: TipoVuelo.INTERNACIONAL,
  },
  { texto: 'vuelos menos de 5 horas', busca: true, duracionMaxima: 5 },
  {
    texto: 'vuelos que no dure más de 5 horas',
    busca: true,
    duracionMaxima: 5,
  },
  { texto: 'vuelos más de 3 horas', busca: false },
  { texto: 'vuelos entre 2 y 4 horas', busca: false },
  { texto: 'vuelos 2 horas y media', busca: false },
  { texto: 'vuelos corto', busca: false },
  { texto: 'vuelos máximo 25 horas', busca: false },
  { texto: 'vuelo 1239', busca: true, codigo: 1239 },
  { texto: 'número 1239', busca: true, codigo: 1239 },
  { texto: 'vuelos a Madrid 1239', busca: true, destino: 'Madrid' },
  {
    texto: 'ida y vuelta de Pereira a Madrid',
    ...PEREIRA_MADRID,
    idaYVuelta: true,
  },
  { texto: 'vuelos para 3 personas', busca: false },
  { texto: 'vuelos a Madrid con wifi', busca: true, destino: 'Madrid' },
  { texto: 'la primera vez que compro tiquetes', busca: false },
];

/** Choques (spec 4.8.1 a 4.8.6). */
export const CASOS_CHOQUES: CasoLectura[] = [
  // «mañana» como fecha o como franja
  {
    texto: 'vuelos a Cali mañana',
    busca: true,
    destino: 'Cali',
    fechas: '2026-12-11',
  },
  {
    texto: 'vuelos a Cali mañana en la mañana',
    busca: true,
    destino: 'Cali',
    fechas: '2026-12-11',
    horaDesde: '06:00',
    horaHasta: '11:59',
  },
  {
    texto: 'vuelos a Cali por la mañana',
    busca: true,
    destino: 'Cali',
    horaDesde: '06:00',
    horaHasta: '11:59',
  },
  { texto: 'vuelos a las 8 de la mañana', busca: false },
  {
    texto: 'vuelos después de las 8 de la mañana',
    busca: true,
    horaDesde: '08:00',
  },
  {
    texto: 'vuelos mañana a las 8 de la mañana',
    busca: true,
    fechas: '2026-12-11',
  },
  {
    texto: 'vuelos mañana por la noche',
    busca: true,
    fechas: '2026-12-11',
    horaDesde: '19:00',
    horaHasta: '23:59',
  },
  {
    texto: 'vuelos el viernes en la tarde',
    busca: true,
    fechas: '2026-12-11',
    horaDesde: '12:00',
    horaHasta: '18:59',
  },
  // «desde»
  { texto: 'vuelos desde Pereira', busca: true, origen: 'Pereira' },
  { texto: 'vuelos desde $200.000', busca: true, precioMinimo: 200_000 },
  { texto: 'vuelos desde las 3', busca: true, horaDesde: '15:00' },
  { texto: 'vuelos desde 3', busca: false },
  {
    texto: 'vuelos desde Pereira desde $200.000',
    busca: true,
    origen: 'Pereira',
    precioMinimo: 200_000,
  },
  {
    texto: 'vuelos desde Pereira desde las 3',
    busca: true,
    origen: 'Pereira',
    horaDesde: '15:00',
  },
  // «entre»
  {
    texto: 'vuelos entre el 12 y el 15',
    busca: true,
    fechas: '2026-12-12..2026-12-15',
  },
  {
    texto: 'vuelos entre las 2 y las 5',
    busca: true,
    horaDesde: '14:00',
    horaHasta: '17:00',
  },
  {
    texto: 'vuelos entre 200 mil y 400 mil',
    busca: true,
    precioMinimo: 200_000,
    precioMaximo: 400_000,
  },
  { texto: 'vuelos entre 2 y 5', busca: false },
  {
    texto: 'vuelos entre el 12 y el 15 entre las 2 y las 5 entre 200k y 400k',
    busca: true,
    fechas: '2026-12-12..2026-12-15',
    horaDesde: '14:00',
    horaHasta: '17:00',
    precioMinimo: 200_000,
    precioMaximo: 400_000,
  },
  // «hasta» y «máximo»
  {
    texto: 'vuelos desde Pereira hasta Madrid',
    busca: true,
    ...{ origen: 'Pereira', destino: 'Madrid' },
  },
  { texto: 'vuelos hasta $500.000', busca: true, precioMaximo: 500_000 },
  { texto: 'vuelos hasta las 6', busca: true, horaHasta: '18:00' },
  { texto: 'vuelos máximo 5 horas', busca: true, duracionMaxima: 5 },
  { texto: 'vuelos máximo a las 8', busca: true, horaHasta: '08:00' },
  { texto: 'vuelos hasta Madrid', busca: false },
  {
    texto: 'vuelos de Pereira hasta Madrid hasta $500.000 hasta las 6',
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    precioMaximo: 500_000,
    horaHasta: '18:00',
  },
  // números sin unidad
  { texto: 'vuelos de 3 a 5', busca: false },
  { texto: 'vuelos 12/12', busca: true, fechas: '2026-12-12' },
  { texto: 'vuelos 3:30', busca: false },
  { texto: 'vuelos #1239', busca: true, codigo: 1239 },
  { texto: 'vuelos 1239', busca: false },
  { texto: '1239', busca: false },
  { texto: 'vuelos 500', busca: false },
  // palabras comunes
  { texto: 'a', busca: false },
  { texto: 'de', busca: false },
  { texto: 'quiero ver la primera vez', busca: false },
  { texto: 'tiquetes normales', busca: false },
  {
    texto: 'hay vuelos a Madrid con wifi y desayuno',
    busca: true,
    destino: 'Madrid',
  },
  // varias cosas a la vez
  {
    texto:
      'quiero vuelos de Pereira a Madrid el viernes en la tarde por menos de 1.500.000 en primera',
    busca: true,
    ...{ origen: 'Pereira', destino: 'Madrid' },
    fechas: '2026-12-11',
    horaDesde: '12:00',
    horaHasta: '18:59',
    precioMaximo: 1_500_000,
    clase: Clase.PRIMERA,
  },
  {
    texto: 'vuelos nacionales baratos a Cali máximo 3 horas',
    busca: true,
    destino: 'Cali',
    tipo: TipoVuelo.NACIONAL,
    barato: true,
    duracionMaxima: 3,
  },
  { texto: 'vuelo 1239 hoy', busca: true, codigo: 1239, fechas: '2026-12-10' },
];

/** Las frases de la antigua búsqueda por atajo, hoy parte del lector (con el 29/11/2026 como hoy). */
export const CASOS_ATAJO: CasoLectura[] = [
  {
    texto: 'vuelos de Pereira a Madrid',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
  },
  {
    texto: 'VUELOS DE BOGOTA A SAN ANDRES',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Bogotá',
    destino: 'San Andrés',
  },
  {
    texto: 'de Santa Marta para Buenos Aires',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Santa Marta',
    destino: 'Buenos Aires',
  },
  {
    texto: 'quiero ir de Cali a Medellín',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Medellín',
  },
  {
    texto: 'quiero viajar de Cali a Medellín',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Medellín',
  },
  {
    texto: 'busco vuelos desde Cali a Medellín',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Medellín',
  },
  {
    texto: 'vuelo de Cali a Medellín',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Medellín',
  },
  {
    texto: 'hay vuelos de Cali a Medellín',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Medellín',
  },
  {
    texto: 'hola, vuelos de Bogota a Cali',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Bogotá',
    destino: 'Cali',
  },
  {
    texto: 'hola, vuelos de Bogota a San Andres por favor',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Bogotá',
    destino: 'San Andrés',
  },
  {
    texto: 'vuelos de Santa Fe de Antioquia a Cali',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Santa Fe de Antioquia',
    destino: 'Cali',
  },
  {
    texto: 'de San José del Guaviare a Santa Fe de Antioquia',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'San José del Guaviare',
    destino: 'Santa Fe de Antioquia',
  },
  {
    texto: 'vuelos de Cali a San José del Guaviare',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'San José del Guaviare',
  },
  {
    texto: 'de San José del Guaviare a Bogotá el 12/12/2026',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'San José del Guaviare',
    destino: 'Bogotá',
    fechas: '2026-12-12',
  },
  {
    texto: 'desde Cali hacia Nueva York mañana',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Nueva York',
    fechas: '2026-11-30',
  },
  {
    texto: 'de Pereira a Madrid para el 12/12/2026',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    fechas: '2026-12-12',
  },
  {
    texto: 'de Pereira a Madrid el 1-2-2027',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    fechas: '2027-02-01',
  },
  {
    texto: 'de Pereira a Madrid hoy',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    fechas: '2026-11-29',
  },
  {
    texto: 'necesito un vuelo de Pereira a Madrid mañana',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    fechas: '2026-11-30',
  },
  {
    texto:
      'me ayudas a buscar vuelos desde Cali hacia Nueva York el 12/12/2026',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Nueva York',
    fechas: '2026-12-12',
  },
  {
    texto: 'vuelos de Cali a Santa Fe de Antioquia hoy',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Cali',
    destino: 'Santa Fe de Antioquia',
    fechas: '2026-11-29',
  },
  {
    texto: 'de Pereira a Madrid el 31/02/2027',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    fechas: 'FORMATO',
  },
  {
    texto: 'de Pereira a Madrid el 1/1/2020',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
    destino: 'Madrid',
    fechas: 'PASADA',
  },
  {
    texto: 'de Pereira a Narnia',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
  },
  {
    texto: 'de Narnia a Pereira',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    destino: 'Pereira',
  },
  {
    texto: 'de Pereira a',
    ahora: AHORA_NOVIEMBRE,
    busca: true,
    origen: 'Pereira',
  },
  { texto: 'hola', ahora: AHORA_NOVIEMBRE, busca: false },
  { texto: '', ahora: AHORA_NOVIEMBRE, busca: false },
];

export const TODOS_LOS_CASOS: readonly CasoLectura[] = [
  ...CASOS_ATAJO,
  ...CASOS_PROXIMO_DIA,
  ...CASOS_INTENCION,
  ...CASOS_RUTA,
  ...CASOS_FECHAS,
  ...CASOS_HORAS,
  ...CASOS_PRECIO,
  ...CASOS_FILTROS,
  ...CASOS_CHOQUES,
];
