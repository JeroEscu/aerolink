import { ClaseVuelo as Clase } from '../../../core/modelos/vuelo';

/**
 * Reglas puras de la solución de UNA reserva pendiente (HU-12; E6, V10, RF-20, J4, RF-27). Es la
 * copia del navegador de `backend/src/vuelos/dominio/solucion-reserva.ts`: las dos cumplen la misma
 * tabla de casos (`reglas-solucion.casos.ts`); si cambia una regla, cambian las dos. Solo da buena
 * experiencia; el backend valida siempre (ARQ-5).
 */

/** Máximo de tiquetes de un cliente en un vuelo (RF-20). */
export const MAX_TIQUETES_POR_CLIENTE_Y_VUELO = 5;

/** Lo que el backend responde en `errores` de un 400 o un 409. */
export interface ErrorCampo {
  campo: string;
  mensaje: string;
}

const TipoResolucion = {
  REPROGRAMAR: 'REPROGRAMAR',
  REUBICAR: 'REUBICAR',
  REINTEGRAR: 'REINTEGRAR',
} as const;
type TipoResolucion = (typeof TipoResolucion)[keyof typeof TipoResolucion];

export type AccionSolucion = 'REPROGRAMAR' | 'REUBICAR';

export interface TiqueteSolucion {
  idTiquete: string;
  clase: Clase;
  /** Dígitos enteros (DAT-3). */
  precioPagado: string;
  /**
   * `claveDocumento` es `md5(tipo_documento|documento)`: sirve para comparar
   * documentos (J4) sin mostrarlos.
   */
  viajero: { idViajero: string; menor: boolean; claveDocumento: string };
}

/** Reserva PAGADA con tiquetes por resolver. */
export interface ReservaSolucion {
  idReserva: string;
  codigoReserva: string;
  idCliente: string;
  tiquetes: TiqueteSolucion[];
}

export interface CandidatoSolucion {
  codigo: number;
  accion: AccionSolucion;
  cupos: Record<Clase, number>;
}

/** Tiquetes pagados del comprador en un vuelo candidato, antes de esta solución (RF-20). */
export interface OcupacionSolucion {
  codigoVuelo: number;
  tiquetesPagados: number;
}

/** Claves de documento de los tiquetes activos de cualquier cliente en un vuelo candidato (J4). */
export interface DocumentosActivosSolucion {
  codigoVuelo: number;
  claves: string[];
}

export interface DatosSolucion {
  reserva: ReservaSolucion;
  candidatos: CandidatoSolucion[];
  ocupacion: OcupacionSolucion[];
  documentosActivos: DocumentosActivosSolucion[];
}

export interface SolucionTiquete {
  idTiquete: string;
  tipo: TipoResolucion;
  codigoVueloNuevo?: number;
}

export interface ErroresSolucion {
  /** 400 `VALIDACION`. */
  validacion: ErrorCampo[];
  /** 409 `CUPO_INSUFICIENTE`; solo se mira si `validacion` está vacío. */
  cupo: ErrorCampo[];
}

/** Tiquetes de la reserva que pasan a un mismo vuelo nuevo: una reserva nueva (V10). */
export interface GrupoTrasladado {
  idReservaOrigen: string;
  idCliente: string;
  codigoVueloNuevo: number;
  tipo: AccionSolucion;
  idsTiquete: string[];
}

export interface ResumenSolucion {
  /** Viajeros de la reserva (N). */
  total: number;
  /** Con solución válida y reserva sin conflicto (X). */
  resueltos: number;
  /** `total - resueltos`: «Faltan N viajeros». */
  pendientes: number;
  /** La reserva incluye un menor y sus soluciones no son iguales (V10, RF-27). */
  menorSinUnificar: boolean;
  reprogramados: number;
  reubicados: number;
  reintegrados: number;
  /** Dígitos enteros (DAT-3). */
  totalReintegrado: string;
  cuposUsados: { codigo: number; ECONOMICA: number; PRIMERA: number }[];
  reservasNuevas: number;
}

export interface RutaIds {
  idOrigen: string;
  idDestino: string;
}

const NOMBRE_CLASE: Record<Clase, string> = {
  ECONOMICA: 'económica',
  PRIMERA: 'primera',
};

/** Texto del campo de una solución (`soluciones[3]`). */
export const campoSolucion = (i: number): string => `soluciones[${i}]`;
/** Campo del error que afecta a toda la reserva (menor sin unificar). */
export const CAMPO_RESERVA = 'reserva';
/** Campo del error de un conjunto incompleto. */
export const CAMPO_SOLUCIONES = 'soluciones';
export const campoVueloClase = (codigo: number, clase: Clase): string => `vuelo:${codigo}:${clase}`;

export const MENSAJE_SOLUCION_INCOMPLETA = 'Elige la solución de todos los viajeros.';
export const mensajeVueloNoDisponible = (codigo: number): string =>
  `El vuelo ${codigo} no está disponible como alternativa para este tiquete.`;
export const MENSAJE_ELIGE_VUELO = 'Elige el vuelo nuevo.';
export const mensajeUsaReubicar = (codigo: number): string =>
  `El vuelo ${codigo} no tiene la misma ruta: usa «Reubicar».`;
export const mensajeUsaReprogramar = (codigo: number): string =>
  `El vuelo ${codigo} tiene la misma ruta: usa «Reprogramar».`;
export const mensajeMenorSinUnificar = (codigoReserva: string): string =>
  `Tu reserva ${codigoReserva} incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.`;
export const mensajeExcedeTiquetes = (codigo: number): string =>
  `Ya tendrías más de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes en el vuelo ${codigo}.`;
export const MENSAJE_DOCUMENTO_REPETIDO = 'Este documento ya tiene un tiquete en este vuelo.';
export const mensajeCupoInsuficiente = (
  codigo: number,
  clase: Clase,
  libres: number,
  asignados: number,
): string =>
  `El vuelo ${codigo} tiene ${libres} ${libres === 1 ? 'cupo libre' : 'cupos libres'} en ${NOMBRE_CLASE[clase]} y elegiste ${asignados}.`;

/**
 * Acción que ofrece un candidato para el vuelo cancelado (V10): misma ruta →
 * REPROGRAMAR; mismo origen o mismo destino sin ser la misma ruta → REUBICAR;
 * en otro caso, `null` (no es candidato).
 */
export function accionPermitida(cancelado: RutaIds, candidato: RutaIds): AccionSolucion | null {
  const mismoOrigen = cancelado.idOrigen === candidato.idOrigen;
  const mismoDestino = cancelado.idDestino === candidato.idDestino;
  if (mismoOrigen && mismoDestino) {
    return TipoResolucion.REPROGRAMAR;
  }
  if (mismoOrigen || mismoDestino) {
    return TipoResolucion.REUBICAR;
  }
  return null;
}

/** Suma exacta de enteros escritos como cadena de dígitos (DAT-3). */
export function sumarDigitos(valores: string[]): string {
  return valores.reduce((s, v) => s + BigInt(v), 0n).toString();
}

/** La reserva incluye al menos un menor de edad (V10, RF-27). */
export function incluyeMenor(reserva: ReservaSolucion): boolean {
  return reserva.tiquetes.some((t) => t.viajero.menor);
}

/**
 * El conjunto de soluciones es exactamente el de tiquetes de la reserva: sin
 * faltantes, sin sobrantes y sin repetidos (E6: todo o nada).
 */
export function conjuntoCompleto(reserva: ReservaSolucion, soluciones: SolucionTiquete[]): boolean {
  const esperados = new Set(reserva.tiquetes.map((t) => t.idTiquete));
  const vistos = new Set<string>();
  for (const s of soluciones) {
    if (!esperados.has(s.idTiquete) || vistos.has(s.idTiquete)) {
      return false;
    }
    vistos.add(s.idTiquete);
  }
  return vistos.size === esperados.size;
}

/** Con un menor, todos los tiquetes deben tener la misma solución y el mismo vuelo. */
function hayMenorSinUnificar(reserva: ReservaSolucion, soluciones: SolucionTiquete[]): boolean {
  if (!incluyeMenor(reserva)) {
    return false;
  }
  const porTiquete = new Map(soluciones.map((s) => [s.idTiquete, s]));
  const distintas = new Set(
    reserva.tiquetes.map((t) => {
      const s = porTiquete.get(t.idTiquete);
      return s ? `${s.tipo}|${s.codigoVueloNuevo ?? ''}` : 'SIN_SOLUCION';
    }),
  );
  return distintas.size > 1;
}

/**
 * Valida la solución de la reserva (V10, RF-20, J4, RF-27) y el cupo acumulado
 * por vuelo nuevo y clase. Los índices de `soluciones[i]` son los del arreglo
 * recibido. Los tiquetes desconocidos se ignoran: `conjuntoCompleto` ya los
 * rechaza.
 */
export function validarSolucion(
  datos: DatosSolucion,
  soluciones: SolucionTiquete[],
): ErroresSolucion {
  const { reserva } = datos;
  const tiquetes = new Map(reserva.tiquetes.map((t) => [t.idTiquete, t]));
  const candidatos = new Map(datos.candidatos.map((c) => [c.codigo, c]));
  const ocupacion = new Map(datos.ocupacion.map((o) => [o.codigoVuelo, o.tiquetesPagados]));
  const validacion: ErrorCampo[] = [];

  // Candidato y acción de cada solución con vuelo nuevo.
  const trasladadas: {
    i: number;
    claveDocumento: string;
    clase: Clase;
    codigo: number;
  }[] = [];
  soluciones.forEach((s, i) => {
    const t = tiquetes.get(s.idTiquete);
    if (!t || s.tipo === TipoResolucion.REINTEGRAR) {
      return;
    }
    if (s.codigoVueloNuevo === undefined || s.codigoVueloNuevo === null) {
      validacion.push({
        campo: campoSolucion(i),
        mensaje: MENSAJE_ELIGE_VUELO,
      });
      return;
    }
    const candidato = candidatos.get(s.codigoVueloNuevo);
    if (!candidato) {
      validacion.push({
        campo: campoSolucion(i),
        mensaje: mensajeVueloNoDisponible(s.codigoVueloNuevo),
      });
      return;
    }
    if (candidato.accion !== s.tipo) {
      validacion.push({
        campo: campoSolucion(i),
        mensaje:
          s.tipo === TipoResolucion.REPROGRAMAR
            ? mensajeUsaReubicar(candidato.codigo)
            : mensajeUsaReprogramar(candidato.codigo),
      });
      return;
    }
    trasladadas.push({
      i,
      claveDocumento: t.viajero.claveDocumento,
      clase: t.clase,
      codigo: candidato.codigo,
    });
  });

  // Reserva con menor: una sola solución y un solo vuelo (V10, RF-27).
  if (hayMenorSinUnificar(reserva, soluciones)) {
    validacion.push({
      campo: CAMPO_RESERVA,
      mensaje: mensajeMenorSinUnificar(reserva.codigoReserva),
    });
  }

  // RF-20: tiquetes del comprador en el vuelo nuevo, ya pagados más los trasladados.
  const porVuelo = new Map<number, typeof trasladadas>();
  for (const t of trasladadas) {
    porVuelo.set(t.codigo, [...(porVuelo.get(t.codigo) ?? []), t]);
  }
  for (const [codigo, grupo] of porVuelo) {
    const previos = ocupacion.get(codigo) ?? 0;
    if (previos + grupo.length > MAX_TIQUETES_POR_CLIENTE_Y_VUELO) {
      for (const t of grupo) {
        validacion.push({
          campo: campoSolucion(t.i),
          mensaje: mensajeExcedeTiquetes(codigo),
        });
      }
    }
  }

  // J4: un documento no puede quedar dos veces en el mismo vuelo nuevo, ni
  // coincidir con un tiquete activo de cualquier cliente.
  const activos = new Map(datos.documentosActivos.map((d) => [d.codigoVuelo, new Set(d.claves)]));
  const vistos = new Set<string>();
  for (const t of trasladadas) {
    const llave = `${t.codigo}|${t.claveDocumento}`;
    if (activos.get(t.codigo)?.has(t.claveDocumento) || vistos.has(llave)) {
      validacion.push({
        campo: campoSolucion(t.i),
        mensaje: MENSAJE_DOCUMENTO_REPETIDO,
      });
    }
    vistos.add(llave);
  }

  // Cupo acumulado por vuelo nuevo y clase (todas las soluciones de la reserva).
  const cupo: ErrorCampo[] = [];
  const asignados = new Map<string, number>();
  for (const t of trasladadas) {
    const llave = `${t.codigo}|${t.clase}`;
    asignados.set(llave, (asignados.get(llave) ?? 0) + 1);
  }
  const llaves = [...asignados.keys()].sort((a, b) => {
    const [ca, la] = a.split('|');
    const [cb, lb] = b.split('|');
    return Number(ca) - Number(cb) || la.localeCompare(lb);
  });
  for (const llave of llaves) {
    const [codigoTexto, clase] = llave.split('|');
    const codigo = Number(codigoTexto);
    const libres = candidatos.get(codigo)?.cupos[clase as Clase] ?? 0;
    const n = asignados.get(llave) ?? 0;
    if (n > libres) {
      cupo.push({
        campo: campoVueloClase(codigo, clase as Clase),
        mensaje: mensajeCupoInsuficiente(codigo, clase as Clase, libres, n),
      });
    }
  }
  return { validacion, cupo };
}

/**
 * Agrupa los tiquetes trasladados por vuelo nuevo: cada grupo es una reserva
 * nueva (V10). Orden estable por código de vuelo nuevo.
 */
export function agruparTrasladados(
  reserva: ReservaSolucion,
  soluciones: SolucionTiquete[],
): GrupoTrasladado[] {
  const existentes = new Set(reserva.tiquetes.map((t) => t.idTiquete));
  const grupos = new Map<number, GrupoTrasladado>();
  for (const s of soluciones) {
    if (
      !existentes.has(s.idTiquete) ||
      s.tipo === TipoResolucion.REINTEGRAR ||
      s.codigoVueloNuevo === undefined ||
      s.codigoVueloNuevo === null
    ) {
      continue;
    }
    const grupo = grupos.get(s.codigoVueloNuevo);
    if (grupo) {
      grupo.idsTiquete.push(s.idTiquete);
    } else {
      grupos.set(s.codigoVueloNuevo, {
        idReservaOrigen: reserva.idReserva,
        idCliente: reserva.idCliente,
        codigoVueloNuevo: s.codigoVueloNuevo,
        tipo: s.tipo,
        idsTiquete: [s.idTiquete],
      });
    }
  }
  return [...grupos.values()].sort((a, b) => a.codigoVueloNuevo - b.codigoVueloNuevo);
}

/**
 * Resumen de la solución. Un viajero está «resuelto» si tiene una solución
 * válida y la reserva no está en conflicto (menor sin unificar); los demás son
 * pendientes y no suman a conteos, total a reembolsar, cupos ni reservas
 * nuevas. Pendiente es: sin solución, con una que `validarSolucion` rechaza
 * para ese tiquete (vuelo sin elegir o no candidato, acción equivocada, RF-20,
 * J4) o de una reserva con un menor sin unificar (V10, RF-27). Los errores de
 * cupo acumulado no hacen pendiente a nadie.
 */
export function resumirSolucion(
  datos: DatosSolucion,
  soluciones: SolucionTiquete[],
): ResumenSolucion {
  const { reserva } = datos;
  const tiquetes = new Map(reserva.tiquetes.map((t) => [t.idTiquete, t]));
  const { validacion } = validarSolucion(datos, soluciones);
  const invalidas = new Set<number>();
  let menorSinUnificar = false;
  for (const e of validacion) {
    const indice = /^soluciones\[(\d+)\]$/.exec(e.campo);
    if (indice) {
      invalidas.add(Number(indice[1]));
    } else if (e.campo === CAMPO_RESERVA) {
      menorSinUnificar = true;
    }
  }

  const montos: string[] = [];
  const usados = new Map<number, { ECONOMICA: number; PRIMERA: number }>();
  const resueltas: SolucionTiquete[] = [];
  let reprogramados = 0;
  let reubicados = 0;
  let reintegrados = 0;
  soluciones.forEach((s, i) => {
    const t = tiquetes.get(s.idTiquete);
    if (!t || invalidas.has(i) || menorSinUnificar) {
      return;
    }
    if (s.tipo === TipoResolucion.REINTEGRAR) {
      reintegrados += 1;
      montos.push(t.precioPagado);
      resueltas.push(s);
      return;
    }
    if (s.codigoVueloNuevo === undefined || s.codigoVueloNuevo === null) {
      return;
    }
    resueltas.push(s);
    if (s.tipo === TipoResolucion.REPROGRAMAR) {
      reprogramados += 1;
    } else {
      reubicados += 1;
    }
    const fila = usados.get(s.codigoVueloNuevo) ?? { ECONOMICA: 0, PRIMERA: 0 };
    fila[t.clase] += 1;
    usados.set(s.codigoVueloNuevo, fila);
  });

  const total = tiquetes.size;
  const resueltos = reprogramados + reubicados + reintegrados;
  return {
    total,
    resueltos,
    pendientes: total - resueltos,
    menorSinUnificar,
    reprogramados,
    reubicados,
    reintegrados,
    totalReintegrado: sumarDigitos(montos),
    cuposUsados: [...usados.entries()]
      .sort(([a], [b]) => a - b)
      .map(([codigo, f]) => ({ codigo, ...f })),
    reservasNuevas: agruparTrasladados(reserva, resueltas).length,
  };
}
