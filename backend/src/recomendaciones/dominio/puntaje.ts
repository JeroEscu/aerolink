import {
  PUNTOS_BUSQUEDA_DESTINO,
  PUNTOS_BUSQUEDA_ORIGEN,
  PUNTOS_COMPRA_DESTINO,
  PUNTOS_COMPRA_ORIGEN,
  PUNTOS_PROMOCION,
  RECOMENDACION_MAX_VUELOS,
  RECOMENDACION_PERIODO_HORAS,
} from '../constantes-recomendaciones';

/**
 * Reglas puras de la recomendación (RC1, RC3, RV14, P1a, P6a). Sin base de
 * datos: las consultas del módulo entregan candidatos, conteos y exclusiones, y
 * aquí se decide.
 */

/** Cuántas veces aparece cada ciudad (por id) en las compras o las búsquedas. */
export type ConteoPorCiudad = ReadonlyMap<string, number>;

export interface HistorialCliente {
  /** Compras PAGADAS que cuentan (RC2, RV15), por ciudad de destino y de origen. */
  comprasPorDestino: ConteoPorCiudad;
  comprasPorOrigen: ConteoPorCiudad;
  /** Búsquedas de los últimos 90 días con ese destino u origen. */
  busquedasPorDestino: ConteoPorCiudad;
  busquedasPorOrigen: ConteoPorCiudad;
}

/** Un vuelo que ya cumple lo de la base: efectivamente PROGRAMADO, ventas abiertas y con cupo. */
export interface CandidatoVuelo {
  codigo: number;
  idCiudadOrigen: string;
  idCiudadDestino: string;
  salida: Date;
  tienePromocion: boolean;
}

/** Lo que RC1 deja fuera aunque el vuelo tenga puntaje. */
export interface ExclusionesCliente {
  /** Vuelos con reserva RESERVADA vigente, PAGADA o ítem en el carrito del cliente (D2). */
  codigosVueloExcluidos: ReadonlySet<number>;
  /** Rutas `origen>destino` con una compra PAGADA de un vuelo que aún no sale. */
  rutasExcluidas: ReadonlySet<string>;
}

export interface VueloPuntuado {
  codigo: number;
  puntaje: number;
  salida: Date;
}

/** Clave de una ruta para `ExclusionesCliente.rutasExcluidas`. */
export function claveRuta(idCiudadOrigen: string, idCiudadDestino: string) {
  return `${idCiudadOrigen}>${idCiudadDestino}`;
}

function suma(conteo: ConteoPorCiudad): number {
  let total = 0;
  for (const n of conteo.values()) {
    total += n;
  }
  return total;
}

/** P6a: al menos una compra que cuente o una búsqueda de 90 días con origen o destino. */
export function tieneHistorial(historial: HistorialCliente): boolean {
  return (
    suma(historial.comprasPorDestino) +
      suma(historial.comprasPorOrigen) +
      suma(historial.busquedasPorDestino) +
      suma(historial.busquedasPorOrigen) >
    0
  );
}

/**
 * RC1 con P1a: 3 por compra con el destino del vuelo, 2 por compra con su
 * origen, 1 por búsqueda con su destino, 1 por búsqueda con su origen y 1 por
 * promoción, esta última solo si lo anterior ya suma. Descarta puntaje 0 y las
 * exclusiones; ordena por puntaje descendente, salida ascendente y código
 * ascendente, y toma los 6 mejores.
 */
export function puntuar(
  candidatos: readonly CandidatoVuelo[],
  historial: HistorialCliente,
  exclusiones: ExclusionesCliente,
): VueloPuntuado[] {
  const puntuados: VueloPuntuado[] = [];
  for (const c of candidatos) {
    if (
      exclusiones.codigosVueloExcluidos.has(c.codigo) ||
      exclusiones.rutasExcluidas.has(
        claveRuta(c.idCiudadOrigen, c.idCiudadDestino),
      )
    ) {
      continue;
    }
    const base =
      PUNTOS_COMPRA_DESTINO *
        (historial.comprasPorDestino.get(c.idCiudadDestino) ?? 0) +
      PUNTOS_COMPRA_ORIGEN *
        (historial.comprasPorOrigen.get(c.idCiudadOrigen) ?? 0) +
      PUNTOS_BUSQUEDA_DESTINO *
        (historial.busquedasPorDestino.get(c.idCiudadDestino) ?? 0) +
      PUNTOS_BUSQUEDA_ORIGEN *
        (historial.busquedasPorOrigen.get(c.idCiudadOrigen) ?? 0);
    if (base <= 0) {
      continue;
    }
    puntuados.push({
      codigo: c.codigo,
      puntaje: base + (c.tienePromocion ? PUNTOS_PROMOCION : 0),
      salida: c.salida,
    });
  }
  puntuados.sort(
    (a, b) =>
      b.puntaje - a.puntaje ||
      a.salida.getTime() - b.salida.getTime() ||
      a.codigo - b.codigo,
  );
  return puntuados.slice(0, RECOMENDACION_MAX_VUELOS);
}

/**
 * RC3: es «nueva» solo si trae al menos un vuelo que no estaba en la anterior.
 * Sin anterior, es nueva si trae algún vuelo.
 */
export function esNueva(
  anteriores: readonly number[],
  nuevos: readonly number[],
): boolean {
  const previos = new Set(anteriores);
  return nuevos.some((codigo) => !previos.has(codigo));
}

/**
 * RV14: se calcula si la fecha es nula o pasaron al menos 24 h desde ella
 * (exactamente 24 h cuenta como cumplido).
 */
export function periodoCumplido(
  fechaUltimoCalculo: Date | null,
  ahora: Date,
): boolean {
  if (fechaUltimoCalculo === null) {
    return true;
  }
  return (
    ahora.getTime() - fechaUltimoCalculo.getTime() >=
    RECOMENDACION_PERIODO_HORAS * 3_600_000
  );
}
