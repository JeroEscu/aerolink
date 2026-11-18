import {
  AccionCandidato,
  CandidatoFuerzaMayor,
  DocumentosActivosFuerzaMayor,
  OcupacionFuerzaMayor,
  PantallaFuerzaMayor,
  ReservaFuerzaMayor,
  ResolucionEnvio,
  TipoSolucion,
} from '../../../core/modelos/fuerza-mayor';
import { ClaseVuelo, formatoPesos } from '../../../core/modelos/vuelo';

/**
 * Lógica pura del lote de fuerza mayor (HU-12; V9, V10, RF-20, RF-26 con J4, RF-27). Es la copia del
 * navegador de `backend/src/vuelos/dominio/lote-fuerza-mayor.ts`: las dos cumplen la misma tabla
 * de casos (`lote.casos.ts`). Solo da buena experiencia; el backend valida siempre (ARQ-5).
 */

/** Máximo de tiquetes de un cliente en un vuelo (RF-20). */
export const MAX_TIQUETES_POR_CLIENTE_Y_VUELO = 5;
export const MOTIVO_MINIMO = 10;
export const MOTIVO_MAXIMO = 300;
export const MENSAJE_ELIGE_VUELO = 'Elige el vuelo nuevo.';
export const MENSAJE_ELIGE_SOLUCION = 'Elige una solución para este tiquete.';

const NOMBRE_CLASE: Record<ClaseVuelo, string> = { ECONOMICA: 'económica', PRIMERA: 'primera' };
const CLASES: ClaseVuelo[] = ['ECONOMICA', 'PRIMERA'];

/* ---------- Tipos mínimos que usan las reglas (subconjunto de la pantalla) ---------- */

export interface TiqueteLote {
  idTiquete: string;
  clase: ClaseVuelo;
  precioPagado: string;
  viajero: { idViajero: string; menor: boolean; claveDocumento: string };
}

export interface ReservaLote {
  idReserva: string;
  codigoReserva: string;
  idCliente: string;
  tiquetes: TiqueteLote[];
}

export interface CandidatoLote {
  codigo: number;
  accion: AccionCandidato;
  cupos: Record<ClaseVuelo, number>;
}

export interface DatosLote {
  reservas: ReservaLote[];
  candidatos: CandidatoLote[];
  ocupacion: OcupacionFuerzaMayor[];
  documentosActivos: DocumentosActivosFuerzaMayor[];
}

export type ResolucionLote = ResolucionEnvio;

export interface ErrorCampo {
  campo: string;
  mensaje: string;
}

export interface ErroresLote {
  /** Lo que el backend respondería con 400 `VALIDACION`. */
  validacion: ErrorCampo[];
  /** Lo que respondería con 409 `CUPO_INSUFICIENTE`. */
  cupo: ErrorCampo[];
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
  /** Dígitos enteros (DAT-3) */
  totalReintegrado: string;
  cuposUsados: { codigo: number; ECONOMICA: number; PRIMERA: number }[];
  reservasNuevas: number;
}

/* ---------- Mensajes (los mismos del backend) ---------- */

export const campoResolucion = (i: number): string => `resoluciones[${i}]`;
export const campoReserva = (idReserva: string): string => `reserva:${idReserva}`;
export const campoVueloClase = (codigo: number, clase: ClaseVuelo): string =>
  `vuelo:${codigo}:${clase}`;

export const mensajeVueloNoDisponible = (codigo: number): string =>
  `El vuelo ${codigo} no está disponible como alternativa para este tiquete.`;
export const mensajeUsaReubicar = (codigo: number): string =>
  `El vuelo ${codigo} no tiene la misma ruta: usa «Reubicar».`;
export const mensajeUsaReprogramar = (codigo: number): string =>
  `El vuelo ${codigo} tiene la misma ruta: usa «Reprogramar».`;
export const mensajeMenorSinUnificar = (codigoReserva: string): string =>
  `La reserva ${codigoReserva} incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.`;
export const mensajeExcedeTiquetes = (codigo: number): string =>
  `El comprador ya tendría más de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes en el vuelo ${codigo}.`;
/** J4: no dice de quién es el otro tiquete. */
export const mensajeDocumentoRepetido = (): string =>
  'Este documento ya tiene un tiquete en este vuelo.';
export const mensajeCupoInsuficiente = (
  codigo: number,
  clase: ClaseVuelo,
  libres: number,
  asignados: number,
): string =>
  `El vuelo ${codigo} tiene ${libres} ${libres === 1 ? 'cupo libre' : 'cupos libres'} en ${NOMBRE_CLASE[clase]} y el lote le asigna ${asignados}.`;

/** Suma exacta de enteros escritos como cadena de dígitos (DAT-3). */
export function sumarDigitos(valores: string[]): string {
  return valores.reduce((s, v) => s + BigInt(v), 0n).toString();
}

function clavesActivasPorVuelo(
  documentos: DocumentosActivosFuerzaMayor[],
): Map<number, Set<string>> {
  const porVuelo = new Map<number, Set<string>>();
  for (const d of documentos) {
    porVuelo.set(d.codigoVuelo, new Set([...(porVuelo.get(d.codigoVuelo) ?? []), ...d.claves]));
  }
  return porVuelo;
}

function indicarTiquetes(reservas: ReservaLote[]) {
  const porId = new Map<string, { reserva: ReservaLote; tiquete: TiqueteLote }>();
  for (const reserva of reservas) {
    for (const tiquete of reserva.tiquetes) {
      porId.set(tiquete.idTiquete, { reserva, tiquete });
    }
  }
  return porId;
}

/** Cupos pedidos por el lote a cada vuelo nuevo y clase, frente a los libres. */
export function cuposPorVueloClase(
  datos: DatosLote,
  resoluciones: ResolucionLote[],
): { codigo: number; clase: ClaseVuelo; libres: number; asignados: number }[] {
  const tiquetes = indicarTiquetes(datos.reservas);
  const candidatos = new Map(datos.candidatos.map((c) => [c.codigo, c]));
  const asignados = new Map<string, number>();
  for (const r of resoluciones) {
    const t = tiquetes.get(r.idTiquete);
    if (!t || r.tipo === 'REINTEGRAR' || r.codigoVueloNuevo == null) {
      continue;
    }
    const llave = `${r.codigoVueloNuevo}|${t.tiquete.clase}`;
    asignados.set(llave, (asignados.get(llave) ?? 0) + 1);
  }
  return [...asignados.keys()]
    .sort((a, b) => {
      const [ca, la] = a.split('|');
      const [cb, lb] = b.split('|');
      return Number(ca) - Number(cb) || la.localeCompare(lb);
    })
    .map((llave) => {
      const [codigoTexto, clase] = llave.split('|');
      const codigo = Number(codigoTexto);
      return {
        codigo,
        clase: clase as ClaseVuelo,
        libres: candidatos.get(codigo)?.cupos[clase as ClaseVuelo] ?? 0,
        asignados: asignados.get(llave) ?? 0,
      };
    });
}

/**
 * Valida el lote (V9, V10, RF-20, RF-26 con J4, RF-27) y el cupo acumulado por vuelo y clase, igual que
 * el backend. Los índices de `resoluciones[i]` son los del arreglo recibido. Un tiquete sin
 * resolución no cuenta en la comprobación de la reserva con un menor (el navegador lo trata
 * aparte como falta; el backend exige el lote completo).
 */
export function validarLote(datos: DatosLote, resoluciones: ResolucionLote[]): ErroresLote {
  const tiquetes = indicarTiquetes(datos.reservas);
  const candidatos = new Map(datos.candidatos.map((c) => [c.codigo, c]));
  const ocupacion = new Map(datos.ocupacion.map((o) => [`${o.idCliente}|${o.codigoVuelo}`, o]));
  const validacion: ErrorCampo[] = [];

  const trasladadas: { i: number; idCliente: string; claveDocumento: string; codigo: number }[] =
    [];
  resoluciones.forEach((r, i) => {
    const t = tiquetes.get(r.idTiquete);
    if (!t || r.tipo === 'REINTEGRAR') {
      return;
    }
    if (r.codigoVueloNuevo === undefined || r.codigoVueloNuevo === null) {
      validacion.push({ campo: campoResolucion(i), mensaje: MENSAJE_ELIGE_VUELO });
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
          r.tipo === 'REPROGRAMAR'
            ? mensajeUsaReubicar(candidato.codigo)
            : mensajeUsaReprogramar(candidato.codigo),
      });
      return;
    }
    trasladadas.push({
      i,
      idCliente: t.reserva.idCliente,
      claveDocumento: t.tiquete.viajero.claveDocumento,
      codigo: candidato.codigo,
    });
  });

  // Reserva con menor: una sola solución y un solo vuelo (V9, RF-27).
  const porTiquete = new Map(resoluciones.map((r) => [r.idTiquete, r]));
  for (const reserva of datos.reservas) {
    if (!reserva.tiquetes.some((t) => t.viajero.menor)) {
      continue;
    }
    const soluciones = new Set<string>();
    for (const t of reserva.tiquetes) {
      const r = porTiquete.get(t.idTiquete);
      if (r) {
        soluciones.add(`${r.tipo}|${r.codigoVueloNuevo ?? ''}`);
      }
    }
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
        validacion.push({ campo: campoResolucion(t.i), mensaje: mensajeExcedeTiquetes(t.codigo) });
      }
    }
  }

  // RF-26 con J4: un documento no puede tener dos tiquetes activos en un vuelo, de cualquier
  // cliente, ni quedar dos veces en el lote hacia el mismo vuelo.
  const activos = clavesActivasPorVuelo(datos.documentosActivos);
  const vistos = new Set<string>();
  for (const t of trasladadas) {
    const llave = `${t.codigo}|${t.claveDocumento}`;
    if (activos.get(t.codigo)?.has(t.claveDocumento) || vistos.has(llave)) {
      validacion.push({ campo: campoResolucion(t.i), mensaje: mensajeDocumentoRepetido() });
    }
    vistos.add(llave);
  }

  // El cupo solo cuenta las resoluciones cuyo vuelo es un candidato con la acción correcta.
  const cupo = cuposPorVueloClase(
    datos,
    trasladadas.map((t) => resoluciones[t.i]),
  )
    .filter((c) => c.asignados > c.libres)
    .map((c) => ({
      campo: campoVueloClase(c.codigo, c.clase),
      mensaje: mensajeCupoInsuficiente(c.codigo, c.clase, c.libres, c.asignados),
    }));
  return { validacion, cupo };
}

/**
 * Resumen del lote. Un tiquete está «resuelto» si tiene una solución válida y su reserva no está
 * en conflicto; los demás son pendientes y no suman a conteos, total a reintegrar, cupos ni
 * reservas nuevas. Pendiente es: sin solución, con una solución que `validarLote` rechaza para ese
 * tiquete (vuelo sin elegir o no candidato, acción equivocada, RF-20, RF-26) o de una reserva con
 * un menor sin unificar (V9, RF-27). Los errores de cupo acumulado no hacen pendiente a nadie.
 */
export function resumirLote(datos: DatosLote, resoluciones: ResolucionLote[]): ResumenLote {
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
  const reservasNuevas = new Set<string>();
  let reprogramados = 0;
  let reubicados = 0;
  let reintegrados = 0;
  resoluciones.forEach((r, i) => {
    const t = tiquetes.get(r.idTiquete);
    if (!t || invalidas.has(i) || enConflicto.has(t.reserva.idReserva)) {
      return;
    }
    if (r.tipo === 'REINTEGRAR') {
      reintegrados += 1;
      montos.push(t.tiquete.precioPagado);
      return;
    }
    if (r.codigoVueloNuevo === undefined || r.codigoVueloNuevo === null) {
      return;
    }
    if (r.tipo === 'REPROGRAMAR') {
      reprogramados += 1;
    } else {
      reubicados += 1;
    }
    const fila = usados.get(r.codigoVueloNuevo) ?? { ECONOMICA: 0, PRIMERA: 0 };
    fila[t.tiquete.clase] += 1;
    usados.set(r.codigoVueloNuevo, fila);
    reservasNuevas.add(`${t.reserva.idReserva}|${r.codigoVueloNuevo}`);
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
    reservasNuevas: reservasNuevas.size,
  };
}

/** `$ 2.337.000` a partir de dígitos enteros. */
export function pesosDeDigitos(digitos: string): string {
  return formatoPesos(Number(digitos));
}

/* ---------- Estado del lote en el navegador ---------- */

/** Solución elegida para un tiquete; `codigoVueloNuevo` null mientras no se elige el vuelo. */
export interface Solucion {
  tipo: TipoSolucion;
  codigoVueloNuevo: number | null;
}

/** `idTiquete` → solución. Un tiquete ausente no tiene solución. */
export type Soluciones = Readonly<Record<string, Solucion>>;

/** `idTiquete` → razón por la que la acción por clase no se aplicó (RF-20 o RF-26 (J4)). */
export type Razones = Readonly<Record<string, string>>;

/** Una solución está completa si es REINTEGRAR o ya tiene vuelo nuevo. */
export function solucionCompleta(s: Solucion | undefined): s is Solucion {
  return s !== undefined && (s.tipo === 'REINTEGRAR' || s.codigoVueloNuevo !== null);
}

/** Resoluciones completas, en el orden de las reservas (así se envían al backend). */
export function resolucionesDe(reservas: ReservaLote[], soluciones: Soluciones): ResolucionLote[] {
  const lista: ResolucionLote[] = [];
  for (const reserva of reservas) {
    for (const t of reserva.tiquetes) {
      const s = soluciones[t.idTiquete];
      if (solucionCompleta(s)) {
        lista.push(
          s.tipo === 'REINTEGRAR'
            ? { idTiquete: t.idTiquete, tipo: s.tipo }
            : { idTiquete: t.idTiquete, tipo: s.tipo, codigoVueloNuevo: s.codigoVueloNuevo! },
        );
      }
    }
  }
  return lista;
}

/** Pone la misma solución a unos tiquetes y les quita la razón. */
export function asignar(
  soluciones: Soluciones,
  razones: Razones,
  ids: string[],
  solucion: Solucion,
): { soluciones: Soluciones; razones: Razones } {
  const nuevas: Record<string, Solucion> = { ...soluciones };
  const sinRazon: Record<string, string> = { ...razones };
  for (const id of ids) {
    nuevas[id] = { ...solucion };
    delete sinRazon[id];
  }
  return { soluciones: nuevas, razones: sinRazon };
}

/**
 * Por qué el vuelo no sirve para estos tiquetes de un mismo comprador (RF-20, RF-26 con J4), o
 * null. `extra.tiquetes` son los del comprador ya asignados a ese vuelo; `extra.claves`, los
 * documentos ya asignados a ese vuelo por cualquier comprador del lote.
 */
function razonDeReglas(
  datos: DatosLote,
  idCliente: string,
  tiquetes: TiqueteLote[],
  codigo: number,
  extra: { tiquetes: number; claves: Set<string> } = { tiquetes: 0, claves: new Set() },
): string | null {
  const ocupacion = datos.ocupacion.find(
    (o) => o.idCliente === idCliente && o.codigoVuelo === codigo,
  );
  const previos = (ocupacion?.tiquetesPagados ?? 0) + extra.tiquetes;
  if (previos + tiquetes.length > MAX_TIQUETES_POR_CLIENTE_Y_VUELO) {
    return mensajeExcedeTiquetes(codigo);
  }
  const activas = clavesActivasPorVuelo(datos.documentosActivos).get(codigo);
  if (
    tiquetes.some(
      (t) => activas?.has(t.viajero.claveDocumento) || extra.claves.has(t.viajero.claveDocumento),
    )
  ) {
    return mensajeDocumentoRepetido();
  }
  return null;
}

/**
 * «Aplicar a la clase» (Clarificación 1): reemplaza lo elegido en esa clase. Los tiquetes para los
 * que el vuelo no sirve (RF-20 o RF-26 (J4), contando los que ya se le asignaron) quedan sin solución,
 * con su razón; los demás reciben la solución. No limita por cupo: eso es un error en vivo.
 */
export function aplicarPorClase(
  datos: DatosLote,
  soluciones: Soluciones,
  razones: Razones,
  clase: ClaseVuelo,
  solucion: Solucion,
): { soluciones: Soluciones; razones: Razones } {
  const nuevas: Record<string, Solucion> = { ...soluciones };
  const nuevasRazones: Record<string, string> = { ...razones };
  const de = datos.reservas.flatMap((r) =>
    r.tiquetes.filter((t) => t.clase === clase).map((t) => ({ reserva: r, tiquete: t })),
  );
  for (const { tiquete } of de) {
    delete nuevas[tiquete.idTiquete];
    delete nuevasRazones[tiquete.idTiquete];
  }
  if (solucion.tipo === 'REINTEGRAR' || solucion.codigoVueloNuevo === null) {
    for (const { tiquete } of de) {
      nuevas[tiquete.idTiquete] = { ...solucion };
    }
    return { soluciones: nuevas, razones: nuevasRazones };
  }
  const codigo = solucion.codigoVueloNuevo;
  // Lo que ya va a ese vuelo desde fuera de esta clase y lo que se va sumando: tiquetes por
  // comprador (RF-20) y documentos de todo el lote (J4).
  const porComprador = new Map<string, number>();
  const claves = new Set<string>();
  const sumar = (idCliente: string, t: TiqueteLote) => {
    porComprador.set(idCliente, (porComprador.get(idCliente) ?? 0) + 1);
    claves.add(t.viajero.claveDocumento);
  };
  const porId = indicarTiquetes(datos.reservas);
  for (const [id, s] of Object.entries(nuevas)) {
    const dato = porId.get(id);
    if (dato && s.tipo !== 'REINTEGRAR' && s.codigoVueloNuevo === codigo) {
      sumar(dato.reserva.idCliente, dato.tiquete);
    }
  }
  for (const { reserva, tiquete } of de) {
    const razon = razonDeReglas(datos, reserva.idCliente, [tiquete], codigo, {
      tiquetes: porComprador.get(reserva.idCliente) ?? 0,
      claves,
    });
    if (razon === null) {
      nuevas[tiquete.idTiquete] = { ...solucion };
      sumar(reserva.idCliente, tiquete);
    } else {
      nuevasRazones[tiquete.idTiquete] = razon;
    }
  }
  return { soluciones: nuevas, razones: nuevasRazones };
}

/* ---------- Opciones de vuelo nuevo para los selectores ---------- */

export interface OpcionVuelo {
  candidato: CandidatoFuerzaMayor;
  /** Clases de los tiquetes para los que se elige */
  clases: ClaseVuelo[];
  /** Sin cupos en alguna de esas clases: la opción va deshabilitada */
  sinCupo: boolean;
  /** «38 libres en primera» o «Sin cupos en primera» */
  detalle: string;
}

function detalleCupos(c: CandidatoFuerzaMayor, clases: ClaseVuelo[]): string {
  const sin = clases.filter((k) => c.cupos[k] <= 0);
  if (sin.length > 0) {
    return `Sin cupos en ${sin.map((k) => NOMBRE_CLASE[k]).join(' y ')}`;
  }
  return clases
    .map((k) => `${c.cupos[k]} ${c.cupos[k] === 1 ? 'libre' : 'libres'} en ${NOMBRE_CLASE[k]}`)
    .join(' · ');
}

/**
 * Candidatos con la acción elegida para unos tiquetes de un mismo comprador. Con `ocultar` se
 * quitan los que incumplen RF-20 o RF-26 (J4) para ellos (Clarificación 1); `conservar` es el vuelo ya
 * elegido, que se mantiene aunque la regla lo oculte para que el selector no quede vacío.
 */
export function opcionesDeVuelo(
  datos: PantallaFuerzaMayor,
  accion: AccionCandidato,
  tiquetes: TiqueteLote[],
  reserva: ReservaFuerzaMayor | null,
  conservar: number | null = null,
): OpcionVuelo[] {
  const clases = CLASES.filter((k) => tiquetes.some((t) => t.clase === k));
  return datos.candidatos
    .filter((c) => c.accion === accion)
    .filter(
      (c) =>
        c.codigo === conservar ||
        reserva === null ||
        razonDeReglas(datos, reserva.idCliente, tiquetes, c.codigo) === null,
    )
    .map((candidato) => ({
      candidato,
      clases,
      sinCupo: clases.some((k) => candidato.cupos[k] <= 0),
      detalle: detalleCupos(candidato, clases),
    }));
}

/* ---------- Faltas, errores en vivo y resumen ---------- */

export interface Faltas {
  /** Tiquetes sin solución completa */
  tiquetes: number;
  /** El motivo no llega a 10 caracteres (vacío incluido) */
  motivo: boolean;
}

export function motivoRecortado(motivo: string): string {
  return motivo.trim();
}

export function calcularFaltas(
  reservas: ReservaLote[],
  soluciones: Soluciones,
  motivo: string,
): Faltas {
  let tiquetes = 0;
  for (const r of reservas) {
    for (const t of r.tiquetes) {
      if (!solucionCompleta(soluciones[t.idTiquete])) {
        tiquetes += 1;
      }
    }
  }
  return { tiquetes, motivo: motivoRecortado(motivo).length < MOTIVO_MINIMO };
}

/** «Faltan: 175 tiquetes sin solución, el motivo.» o null si no falta nada. */
export function textoFaltan(f: Faltas): string | null {
  const partes: string[] = [];
  if (f.tiquetes > 0) {
    partes.push(
      `${f.tiquetes} ${f.tiquetes === 1 ? 'tiquete sin solución' : 'tiquetes sin solución'}`,
    );
  }
  if (f.motivo) {
    partes.push('el motivo');
  }
  return partes.length === 0 ? null : `Faltan: ${partes.join(', ')}.`;
}

/**
 * Un error que se marca en la pantalla. `punto` agrupa lo que cuenta como un solo punto de
 * «Revisa los N puntos»: `motivo`, `tiquete:<id>`, `reserva:<id>` o `vuelo:<codigo>`.
 */
export interface ErrorLote {
  campo: string;
  punto: string;
  mensaje: string;
  /** Texto corto para el aviso de arriba: «el vuelo 1019 sin cupos suficientes» */
  etiqueta: string;
}

const ORDEN_PUNTO: Record<string, number> = { motivo: 0, vuelo: 1, reserva: 2, tiquete: 3 };

const claseDePunto = (punto: string): string => punto.split(':')[0];

/** Quita los repetidos por `punto` y ordena como el aviso de `HU12-V5`. */
export function puntosDe(errores: ErrorLote[]): ErrorLote[] {
  const vistos = new Set<string>();
  const unicos = errores.filter((e) => {
    if (vistos.has(e.punto)) {
      return false;
    }
    vistos.add(e.punto);
    return true;
  });
  return unicos
    .map((e, i) => ({ e, i }))
    .sort(
      (a, b) =>
        ORDEN_PUNTO[claseDePunto(a.e.punto)] - ORDEN_PUNTO[claseDePunto(b.e.punto)] || a.i - b.i,
    )
    .map(({ e }) => e);
}

type TiqueteConNombre = ReservaFuerzaMayor['tiquetes'][number];

function nombreViajero(t: TiqueteConNombre): string {
  return `${t.viajero.nombres} ${t.viajero.apellidos}`.trim() || 'un viajero';
}

function errorDeCampo(datos: PantallaFuerzaMayor, ids: string[], e: ErrorCampo): ErrorLote | null {
  const reservas = datos.reservas;
  const tiquetes = new Map<string, TiqueteConNombre>();
  for (const r of reservas) {
    for (const t of r.tiquetes) {
      tiquetes.set(t.idTiquete, t);
    }
  }
  const coincide = /^resoluciones(?:\[(\d+)\]|\.(\d+)(?:\..*)?)$/.exec(e.campo);
  if (coincide) {
    const id = ids[Number(coincide[1] ?? coincide[2])];
    const dato = id === undefined ? undefined : tiquetes.get(id);
    if (!dato) {
      return null;
    }
    const nombre = nombreViajero(dato);
    return {
      campo: `tiquete:${id}`,
      punto: `tiquete:${id}`,
      mensaje: e.mensaje,
      etiqueta: `el tiquete de ${nombre}`,
    };
  }
  if (e.campo === 'motivo') {
    return { campo: 'motivo', punto: 'motivo', mensaje: e.mensaje, etiqueta: 'el motivo' };
  }
  const reserva = /^reserva:(.+)$/.exec(e.campo);
  if (reserva) {
    const r = reservas.find((x) => x.idReserva === reserva[1]);
    return r
      ? {
          campo: e.campo,
          punto: e.campo,
          mensaje: e.mensaje,
          etiqueta: `la reserva ${r.codigoReserva}`,
        }
      : null;
  }
  const vuelo = /^vuelo:(\d+):(ECONOMICA|PRIMERA)$/.exec(e.campo);
  if (vuelo) {
    return {
      campo: e.campo,
      punto: `vuelo:${vuelo[1]}`,
      mensaje: e.mensaje,
      etiqueta: `el vuelo ${vuelo[1]} sin cupos suficientes`,
    };
  }
  return null;
}

/**
 * Errores de un rechazo del backend (400 o 409) ubicados en la pantalla. `ids` son los
 * `idTiquete` en el orden en que se enviaron. Lo que no se puede ubicar va en `sinUbicar`.
 */
export function ubicarErroresDelServidor(
  datos: PantallaFuerzaMayor,
  ids: string[],
  errores: ErrorCampo[],
): { errores: ErrorLote[]; sinUbicar: string[] } {
  const ubicados: ErrorLote[] = [];
  const sinUbicar: string[] = [];
  for (const e of errores) {
    const ubicado = errorDeCampo(datos, ids, e);
    if (ubicado) {
      ubicados.push(ubicado);
    } else {
      sinUbicar.push(e.mensaje);
    }
  }
  return { errores: ubicados, sinUbicar };
}

/**
 * Errores que se ven en vivo (`HU12-V5`): motivo corto, tiquetes con una regla incumplida, tiquetes
 * que quedaron sin solución por una razón (Clarificación 1) o en una clase ya aplicada
 * (`aplicadas`), reserva con un menor sin unificar y vuelo sin cupo suficiente para el lote.
 */
export function erroresEnVivo(
  datos: PantallaFuerzaMayor,
  soluciones: Soluciones,
  razones: Razones,
  motivo: string,
  aplicadas: readonly ClaseVuelo[] = [],
): ErrorLote[] {
  const errores: ErrorLote[] = [];
  const largo = motivoRecortado(motivo).length;
  if (largo > 0 && (largo < MOTIVO_MINIMO || largo > MOTIVO_MAXIMO)) {
    errores.push({
      campo: 'motivo',
      punto: 'motivo',
      mensaje: `El motivo debe tener entre ${MOTIVO_MINIMO} y ${MOTIVO_MAXIMO} caracteres (ahora tiene ${largo}).`,
      etiqueta: 'el motivo',
    });
  }

  const resoluciones = resolucionesDe(datos.reservas, soluciones);
  const ids = resoluciones.map((r) => r.idTiquete);
  const { validacion, cupo } = validarLote(datos, resoluciones);
  for (const e of validacion) {
    const ubicado = errorDeCampo(datos, ids, e);
    if (ubicado) {
      errores.push(ubicado);
    }
  }
  for (const e of cupo) {
    const ubicado = errorDeCampo(datos, ids, e);
    const m = /^vuelo:(\d+):(ECONOMICA|PRIMERA)$/.exec(e.campo);
    const fila = m
      ? cuposPorVueloClase(datos, resoluciones).find(
          (c) => c.codigo === Number(m[1]) && c.clase === m[2],
        )
      : undefined;
    if (ubicado && fila) {
      const sobran = fila.asignados - fila.libres;
      ubicado.mensaje = `${e.mensaje} Quita al menos ${sobran} ${sobran === 1 ? 'tiquete' : 'tiquetes'} o elige otro vuelo.`;
      errores.push(ubicado);
    }
  }

  // Tiquetes sin solución que se marcan: con razón, o de una clase a la que ya se aplicó una solución.
  for (const reserva of datos.reservas) {
    for (const t of reserva.tiquetes) {
      const s = soluciones[t.idTiquete];
      if (solucionCompleta(s)) {
        continue;
      }
      const razon = razones[t.idTiquete];
      if (razon === undefined && !aplicadas.includes(t.clase)) {
        continue;
      }
      errores.push({
        campo: `tiquete:${t.idTiquete}`,
        punto: `tiquete:${t.idTiquete}`,
        mensaje: razon ?? (s ? MENSAJE_ELIGE_VUELO : MENSAJE_ELIGE_SOLUCION),
        etiqueta: `el tiquete de ${nombreViajero(t)} sin solución`,
      });
    }
  }
  return errores;
}

/** «Revisa los 4 puntos marcados antes de confirmar: …» o null si no hay puntos. */
export function textoRevisa(puntos: ErrorLote[]): string | null {
  if (puntos.length === 0) {
    return null;
  }
  return puntos.length === 1
    ? 'Revisa el punto marcado antes de confirmar'
    : `Revisa los ${puntos.length} puntos marcados antes de confirmar`;
}

/** Valor que muestra el selector de solución de una reserva con un menor. */
export type SolucionDeReserva =
  { estado: 'SIN_ELEGIR' } | { estado: 'DISTINTAS' } | { estado: 'UNIFICADA'; solucion: Solucion };

/**
 * Solución común de los tiquetes de una reserva: unificada si todos tienen la misma, distintas si
 * hay dos soluciones diferentes, y sin elegir en cualquier otro caso (por ejemplo, una parcial).
 */
export function solucionDeReserva(reserva: ReservaLote, soluciones: Soluciones): SolucionDeReserva {
  const clave = (s: Solucion | undefined) => (s ? `${s.tipo}|${s.codigoVueloNuevo ?? ''}` : null);
  const lista = reserva.tiquetes.map((t) => soluciones[t.idTiquete]);
  const claves = new Set(lista.map(clave));
  if (claves.size === 1 && lista[0] !== undefined) {
    return { estado: 'UNIFICADA', solucion: lista[0] };
  }
  const resueltas = new Set(lista.filter((s) => s !== undefined).map(clave));
  return resueltas.size > 1 ? { estado: 'DISTINTAS' } : { estado: 'SIN_ELEGIR' };
}
