import { Clase } from '../../common/enums/clase.enum';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import { ErrorCampo } from '../../common/errores/error-api';
import { MAX_TIQUETES_POR_CLIENTE_Y_VUELO } from '../constantes-vuelos';

/**
 * Reglas puras del lote de resoluciones de una cancelación por fuerza mayor
 * (HU-12; V9, V10, RF-20, J4, RF-27). No tocan la base ni el reloj: reciben
 * los datos con la forma de `GET /admin/vuelos/:codigo/fuerza-mayor`. El
 * frontend tiene una copia en `lote.ts` con la misma tabla de casos
 * (`lote-fuerza-mayor.casos.ts`); si cambia una regla, cambian las dos.
 */

export type AccionLote = TipoResolucion.REPROGRAMAR | TipoResolucion.REUBICAR;

export interface TiqueteLote {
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
export interface ReservaLote {
  idReserva: string;
  codigoReserva: string;
  idCliente: string;
  tiquetes: TiqueteLote[];
}

export interface CandidatoLote {
  codigo: number;
  accion: AccionLote;
  cupos: Record<Clase, number>;
}

/** Lo que ya ocupa un cliente en un vuelo candidato (RF-20). */
export interface OcupacionLote {
  idCliente: string;
  codigoVuelo: number;
  tiquetesPagados: number;
}

/** Claves de documento de los tiquetes activos de cualquier cliente en un vuelo candidato (J4). */
export interface DocumentosActivosLote {
  codigoVuelo: number;
  claves: string[];
}

export interface DatosLote {
  reservas: ReservaLote[];
  candidatos: CandidatoLote[];
  ocupacion: OcupacionLote[];
  documentosActivos: DocumentosActivosLote[];
}

export interface ResolucionLote {
  idTiquete: string;
  tipo: TipoResolucion;
  codigoVueloNuevo?: number;
}

export interface ErroresLote {
  /** 400 `VALIDACION`. */
  validacion: ErrorCampo[];
  /** 409 `CUPO_INSUFICIENTE`; solo se mira si `validacion` está vacío. */
  cupo: ErrorCampo[];
}

export interface GrupoTrasladado {
  idReservaOrigen: string;
  idCliente: string;
  codigoVueloNuevo: number;
  tipo: AccionLote;
  idsTiquete: string[];
}

export interface ResumenLote {
  /** Tiquetes por resolver (N). */
  total: number;
  /** Con solución válida y reserva sin conflicto (X). */
  resueltos: number;
  /** `total - resueltos`. */
  pendientes: number;
  /** Códigos de las reservas con un menor sin unificar, en el orden recibido. */
  reservasPorCorregir: string[];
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
  [Clase.ECONOMICA]: 'económica',
  [Clase.PRIMERA]: 'primera',
};

/** Texto del campo de una resolución (`resoluciones[3]`). */
export const campoResolucion = (i: number): string => `resoluciones[${i}]`;
export const campoReserva = (idReserva: string): string =>
  `reserva:${idReserva}`;
export const campoVueloClase = (codigo: number, clase: Clase): string =>
  `vuelo:${codigo}:${clase}`;

export const mensajeVueloNoDisponible = (codigo: number): string =>
  `El vuelo ${codigo} no está disponible como alternativa para este tiquete.`;
export const MENSAJE_ELIGE_VUELO = 'Elige el vuelo nuevo.';
export const mensajeUsaReubicar = (codigo: number): string =>
  `El vuelo ${codigo} no tiene la misma ruta: usa «Reubicar».`;
export const mensajeUsaReprogramar = (codigo: number): string =>
  `El vuelo ${codigo} tiene la misma ruta: usa «Reprogramar».`;
export const mensajeMenorSinUnificar = (codigoReserva: string): string =>
  `La reserva ${codigoReserva} incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.`;
export const mensajeExcedeTiquetes = (codigo: number): string =>
  `El comprador ya tendría más de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes en el vuelo ${codigo}.`;
export const MENSAJE_DOCUMENTO_REPETIDO =
  'Este documento ya tiene un tiquete en este vuelo.';
export const mensajeCupoInsuficiente = (
  codigo: number,
  clase: Clase,
  libres: number,
  asignados: number,
): string =>
  `El vuelo ${codigo} tiene ${libres} ${libres === 1 ? 'cupo libre' : 'cupos libres'} en ${NOMBRE_CLASE[clase]} y el lote le asigna ${asignados}.`;

/**
 * Acción que ofrece un candidato para el vuelo cancelado (V10): misma ruta →
 * REPROGRAMAR; mismo origen o mismo destino sin ser la misma ruta → REUBICAR;
 * en otro caso, `null` (no es candidato).
 */
export function accionPermitida(
  cancelado: RutaIds,
  candidato: RutaIds,
): AccionLote | null {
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

function indicarTiquetes(reservas: ReservaLote[]) {
  const porId = new Map<
    string,
    { reserva: ReservaLote; tiquete: TiqueteLote }
  >();
  for (const reserva of reservas) {
    for (const tiquete of reserva.tiquetes) {
      porId.set(tiquete.idTiquete, { reserva, tiquete });
    }
  }
  return porId;
}

/**
 * El conjunto de tiquetes resueltos es exactamente el de tiquetes por resolver:
 * sin faltantes, sin sobrantes y sin repetidos (V9).
 */
export function conjuntoCompleto(
  reservas: ReservaLote[],
  resoluciones: ResolucionLote[],
): boolean {
  const esperados = indicarTiquetes(reservas);
  const vistos = new Set<string>();
  for (const r of resoluciones) {
    if (!esperados.has(r.idTiquete) || vistos.has(r.idTiquete)) {
      return false;
    }
    vistos.add(r.idTiquete);
  }
  return vistos.size === esperados.size;
}

/**
 * Valida el lote (V9, V10, RF-20, J4, RF-27) y el cupo acumulado por vuelo
 * nuevo y clase. Los índices de `resoluciones[i]` son los del arreglo recibido.
 * Los tiquetes desconocidos se ignoran: `conjuntoCompleto` ya los rechaza.
 */
export function validarLote(
  datos: DatosLote,
  resoluciones: ResolucionLote[],
): ErroresLote {
  const tiquetes = indicarTiquetes(datos.reservas);
  const candidatos = new Map(datos.candidatos.map((c) => [c.codigo, c]));
  const ocupacion = new Map(
    datos.ocupacion.map((o) => [`${o.idCliente}|${o.codigoVuelo}`, o]),
  );
  const validacion: ErrorCampo[] = [];

  // Candidato y acción de cada resolución con vuelo nuevo.
  const trasladadas: {
    i: number;
    idCliente: string;
    claveDocumento: string;
    clase: Clase;
    codigo: number;
  }[] = [];
  resoluciones.forEach((r, i) => {
    const t = tiquetes.get(r.idTiquete);
    if (!t || r.tipo === TipoResolucion.REINTEGRAR) {
      return;
    }
    if (r.codigoVueloNuevo === undefined || r.codigoVueloNuevo === null) {
      validacion.push({
        campo: campoResolucion(i),
        mensaje: MENSAJE_ELIGE_VUELO,
      });
      return;
    }
    const candidato = candidatos.get(r.codigoVueloNuevo);
    if (!candidato) {
      validacion.push({
        campo: campoResolucion(i),
        mensaje: mensajeVueloNoDisponible(r.codigoVueloNuevo),
      });
      return;
    }
    if (candidato.accion !== r.tipo) {
      validacion.push({
        campo: campoResolucion(i),
        mensaje:
          r.tipo === TipoResolucion.REPROGRAMAR
            ? mensajeUsaReubicar(candidato.codigo)
            : mensajeUsaReprogramar(candidato.codigo),
      });
      return;
    }
    trasladadas.push({
      i,
      idCliente: t.reserva.idCliente,
      claveDocumento: t.tiquete.viajero.claveDocumento,
      clase: t.tiquete.clase,
      codigo: candidato.codigo,
    });
  });

  // Reserva con menor: una sola solución y un solo vuelo (V9, RF-27).
  const porTiquete = new Map(resoluciones.map((r) => [r.idTiquete, r]));
  for (const reserva of datos.reservas) {
    if (!reserva.tiquetes.some((t) => t.viajero.menor)) {
      continue;
    }
    const soluciones = new Set(
      reserva.tiquetes.map((t) => {
        const r = porTiquete.get(t.idTiquete);
        return r ? `${r.tipo}|${r.codigoVueloNuevo ?? ''}` : 'SIN_SOLUCION';
      }),
    );
    if (soluciones.size > 1) {
      validacion.push({
        campo: campoReserva(reserva.idReserva),
        mensaje: mensajeMenorSinUnificar(reserva.codigoReserva),
      });
    }
  }

  // RF-20: tiquetes del cliente en el vuelo nuevo, ya pagados más los trasladados.
  const porClienteYVuelo = new Map<string, typeof trasladadas>();
  for (const t of trasladadas) {
    const llave = `${t.idCliente}|${t.codigo}`;
    porClienteYVuelo.set(llave, [...(porClienteYVuelo.get(llave) ?? []), t]);
  }
  for (const [llave, grupo] of porClienteYVuelo) {
    const previos = ocupacion.get(llave)?.tiquetesPagados ?? 0;
    if (previos + grupo.length > MAX_TIQUETES_POR_CLIENTE_Y_VUELO) {
      for (const t of grupo) {
        validacion.push({
          campo: campoResolucion(t.i),
          mensaje: mensajeExcedeTiquetes(t.codigo),
        });
      }
    }
  }

  // J4: un documento no puede quedar dos veces en el mismo vuelo nuevo, ni
  // coincidir con un tiquete activo de cualquier cliente.
  const activos = new Map(
    datos.documentosActivos.map((d) => [d.codigoVuelo, new Set(d.claves)]),
  );
  const vistos = new Set<string>();
  for (const t of trasladadas) {
    const llave = `${t.codigo}|${t.claveDocumento}`;
    if (activos.get(t.codigo)?.has(t.claveDocumento) || vistos.has(llave)) {
      validacion.push({
        campo: campoResolucion(t.i),
        mensaje: MENSAJE_DOCUMENTO_REPETIDO,
      });
    }
    vistos.add(llave);
  }

  // Cupo acumulado por vuelo nuevo y clase (todas las resoluciones que lo eligen).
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
 * Agrupa los tiquetes trasladados por (reserva de origen, vuelo nuevo): cada
 * grupo es una reserva nueva (V10). Orden estable: por vuelo nuevo y, dentro,
 * por orden de las reservas recibidas.
 */
export function agruparTrasladados(
  reservas: ReservaLote[],
  resoluciones: ResolucionLote[],
): GrupoTrasladado[] {
  const tiquetes = indicarTiquetes(reservas);
  const orden = new Map(reservas.map((r, i) => [r.idReserva, i]));
  const grupos = new Map<string, GrupoTrasladado>();
  for (const r of resoluciones) {
    const t = tiquetes.get(r.idTiquete);
    if (
      !t ||
      r.tipo === TipoResolucion.REINTEGRAR ||
      r.codigoVueloNuevo === undefined
    ) {
      continue;
    }
    const llave = `${t.reserva.idReserva}|${r.codigoVueloNuevo}`;
    const grupo = grupos.get(llave);
    if (grupo) {
      grupo.idsTiquete.push(r.idTiquete);
    } else {
      grupos.set(llave, {
        idReservaOrigen: t.reserva.idReserva,
        idCliente: t.reserva.idCliente,
        codigoVueloNuevo: r.codigoVueloNuevo,
        tipo: r.tipo,
        idsTiquete: [r.idTiquete],
      });
    }
  }
  return [...grupos.values()].sort(
    (a, b) =>
      a.codigoVueloNuevo - b.codigoVueloNuevo ||
      (orden.get(a.idReservaOrigen) ?? 0) - (orden.get(b.idReservaOrigen) ?? 0),
  );
}

/**
 * Resumen del lote. Un tiquete está «resuelto» si tiene una solución válida y su
 * reserva no está en conflicto; los demás son pendientes y no suman a conteos,
 * total a reintegrar, cupos ni reservas nuevas. Pendiente es: sin solución, con
 * una solución que `validarLote` rechaza para ese tiquete (vuelo sin elegir o no
 * candidato, acción equivocada, RF-20, J4) o de una reserva con un menor sin
 * unificar (V9, RF-27). Los errores de cupo acumulado no hacen pendiente a nadie.
 */
export function resumirLote(
  datos: DatosLote,
  resoluciones: ResolucionLote[],
): ResumenLote {
  const { reservas } = datos;
  const tiquetes = indicarTiquetes(reservas);
  const { validacion } = validarLote(datos, resoluciones);
  const invalidas = new Set<number>();
  const enConflicto = new Set<string>();
  for (const e of validacion) {
    const indice = /^resoluciones\[(\d+)\]$/.exec(e.campo);
    if (indice) {
      invalidas.add(Number(indice[1]));
    } else if (e.campo.startsWith('reserva:')) {
      enConflicto.add(e.campo.slice('reserva:'.length));
    }
  }

  const montos: string[] = [];
  const usados = new Map<number, { ECONOMICA: number; PRIMERA: number }>();
  const resueltas: ResolucionLote[] = [];
  let reprogramados = 0;
  let reubicados = 0;
  let reintegrados = 0;
  resoluciones.forEach((r, i) => {
    const t = tiquetes.get(r.idTiquete);
    if (!t || invalidas.has(i) || enConflicto.has(t.reserva.idReserva)) {
      return;
    }
    if (r.tipo === TipoResolucion.REINTEGRAR) {
      reintegrados += 1;
      montos.push(t.tiquete.precioPagado);
      resueltas.push(r);
      return;
    }
    if (r.codigoVueloNuevo === undefined || r.codigoVueloNuevo === null) {
      return;
    }
    resueltas.push(r);
    if (r.tipo === TipoResolucion.REPROGRAMAR) {
      reprogramados += 1;
    } else {
      reubicados += 1;
    }
    const fila = usados.get(r.codigoVueloNuevo) ?? { ECONOMICA: 0, PRIMERA: 0 };
    fila[t.tiquete.clase] += 1;
    usados.set(r.codigoVueloNuevo, fila);
  });

  const total = tiquetes.size;
  const resueltos = reprogramados + reubicados + reintegrados;
  return {
    total,
    resueltos,
    pendientes: total - resueltos,
    reservasPorCorregir: reservas
      .filter((r) => enConflicto.has(r.idReserva))
      .map((r) => r.codigoReserva),
    reprogramados,
    reubicados,
    reintegrados,
    totalReintegrado: sumarDigitos(montos),
    cuposUsados: [...usados.entries()]
      .sort(([a], [b]) => a - b)
      .map(([codigo, f]) => ({ codigo, ...f })),
    reservasNuevas: agruparTrasladados(reservas, resueltas).length,
  };
}
