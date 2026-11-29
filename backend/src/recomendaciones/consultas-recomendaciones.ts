import { Clase } from '../common/enums/clase.enum';
import { cuposClaseSql } from '../vuelos/dominio/cupos';
import {
  efectivamenteProgramado,
  visibleSegunU2,
} from '../vuelos/dominio/estado-efectivo';
import { porcentajeVigenteSql, precioVueloSql } from '../vuelos/dominio/precio';
import { RECOMENDACION_DIAS_BUSQUEDAS } from './constantes-recomendaciones';
import {
  CandidatoVuelo,
  claveRuta,
  ConteoPorCiudad,
  ExclusionesCliente,
  HistorialCliente,
} from './dominio/puntaje';

/** Lo que tienen en común `DataSource` y `EntityManager` (la transacción del cálculo). */
export interface Ejecutor {
  query<T = unknown>(consulta: string, parametros?: unknown[]): Promise<T>;
}

/** Última recomendación guardada de un cliente, con todos sus vuelos sin filtrar. */
export interface RecomendacionGuardada {
  id: string;
  fechaGeneracion: Date;
  vista: boolean;
  notificadaPorCorreo: boolean;
  fechaNotificacion: Date | null;
  vuelos: { codigo: number; puntaje: number }[];
}

/** Datos del vuelo para mostrarlo en una tarjeta o en el correo. */
export interface FilaVueloRecomendable {
  codigo_vuelo: number;
  tipo: string;
  salida: Date;
  imagen: string | null;
  costo_economica: string;
  costo_primera: string;
  origen: string;
  zona_origen: string;
  destino: string;
  promocion: number | null;
  precio_economica: string;
  precio_primera: string;
  cupos_economica: number;
  cupos_primera: number;
  id_ciudad_origen: string;
  id_ciudad_destino: string;
}

/**
 * Consultas del módulo (SEG-2: parametrizadas; los fragmentos SQL los arman las
 * funciones de `vuelos/dominio`, que validan sus alias). Reglas que se
 * reutilizan sin copiarlas: `efectivamenteProgramado` y `visibleSegunU2` (V4,
 * U2, J7), `cuposClaseSql` (cupos) y `precioVueloSql` (precio con promoción).
 * Ninguna bloquea filas de vuelos, reservas, sillas ni tarjetas (BD-6).
 */

const CUPOS_ECONOMICA = cuposClaseSql('v', Clase.ECONOMICA);
const CUPOS_PRIMERA = cuposClaseSql('v', Clase.PRIMERA);

/** Vuelos que el cliente puede comprar hoy: ventas abiertas y cupo en alguna clase (RV15). */
const VALIDO = `${efectivamenteProgramado('v')} AND ${visibleSegunU2('v')}
         AND (${CUPOS_ECONOMICA} > 0 OR ${CUPOS_PRIMERA} > 0)`;

/** Una reserva que cuenta como compra: PAGADA y de un vuelo que no está CANCELADO (RC2, RV15). */
const COMPRAS = `FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       WHERE r.id_cliente = $1 AND r.estado = 'PAGADA' AND v.estado <> 'CANCELADO'`;

function aMapa(filas: { id: string | null; n: string }[]): ConteoPorCiudad {
  const mapa = new Map<string, number>();
  for (const f of filas) {
    if (f.id) {
      mapa.set(f.id, Number(f.n));
    }
  }
  return mapa;
}

/** Historial del cliente para RC1: compras sin límite y búsquedas de los últimos 90 días. */
export async function leerHistorial(
  ejecutor: Ejecutor,
  idCliente: string,
): Promise<HistorialCliente> {
  const agrupar = (columna: 'id_ciudad_destino' | 'id_ciudad_origen') =>
    ejecutor.query<{ id: string; n: string }[]>(
      `SELECT v.${columna}::text AS id, count(*) AS n ${COMPRAS} GROUP BY v.${columna}`,
      [idCliente],
    );
  const buscar = (clave: 'destino' | 'origen') =>
    ejecutor.query<{ id: string; n: string }[]>(
      `SELECT b.criterios ->> '${clave}' AS id, count(*) AS n
         FROM busqueda b
        WHERE b.id_cliente = $1
          AND b.fecha_hora > now() - ($2::int * interval '1 day')
          AND b.criterios ->> '${clave}' IS NOT NULL
        GROUP BY 1`,
      [idCliente, RECOMENDACION_DIAS_BUSQUEDAS],
    );
  // En serie: el ejecutor puede ser la conexión de una transacción, que no admite
  // dos consultas a la vez.
  const cDestino = await agrupar('id_ciudad_destino');
  const cOrigen = await agrupar('id_ciudad_origen');
  const bDestino = await buscar('destino');
  const bOrigen = await buscar('origen');
  return {
    comprasPorDestino: aMapa(cDestino),
    comprasPorOrigen: aMapa(cOrigen),
    busquedasPorDestino: aMapa(bDestino),
    busquedasPorOrigen: aMapa(bOrigen),
  };
}

/**
 * Exclusiones de RC1 y D2: vuelos con reserva RESERVADA vigente, PAGADA o ítem
 * en el carrito del cliente, y rutas con una compra PAGADA de un vuelo que aún
 * no sale.
 */
export async function leerExclusiones(
  ejecutor: Ejecutor,
  idCliente: string,
): Promise<ExclusionesCliente> {
  const vuelos = await ejecutor.query<{ codigo_vuelo: number }[]>(
    `SELECT DISTINCT r.codigo_vuelo
         FROM reserva r
        WHERE r.id_cliente = $1
          AND (r.estado IN ('PAGADA', 'EN_CARRITO')
               OR (r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()))`,
    [idCliente],
  );
  const rutas = await ejecutor.query<{ origen: string; destino: string }[]>(
    `SELECT DISTINCT v.id_ciudad_origen::text AS origen, v.id_ciudad_destino::text AS destino
       FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
      WHERE r.id_cliente = $1 AND r.estado = 'PAGADA' AND ${efectivamenteProgramado('v')}`,
    [idCliente],
  );
  return {
    codigosVueloExcluidos: new Set(vuelos.map((f) => Number(f.codigo_vuelo))),
    rutasExcluidas: new Set(rutas.map((f) => claveRuta(f.origen, f.destino))),
  };
}

/** Vuelos válidos hoy (efectivamente PROGRAMADOS, ventas abiertas y con cupo), con su promoción. */
export async function leerCandidatos(
  ejecutor: Ejecutor,
): Promise<CandidatoVuelo[]> {
  const filas = await ejecutor.query<
    {
      codigo_vuelo: number;
      id_ciudad_origen: string;
      id_ciudad_destino: string;
      salida: Date;
      tiene_promocion: boolean;
    }[]
  >(
    `SELECT v.codigo_vuelo, v.id_ciudad_origen::text AS id_ciudad_origen,
            v.id_ciudad_destino::text AS id_ciudad_destino, v.salida,
            (${porcentajeVigenteSql('v')} IS NOT NULL) AS tiene_promocion
       FROM vuelo v
      WHERE ${VALIDO}`,
  );
  return filas.map((f) => ({
    codigo: Number(f.codigo_vuelo),
    idCiudadOrigen: f.id_ciudad_origen,
    idCiudadDestino: f.id_ciudad_destino,
    salida: new Date(f.salida),
    tienePromocion: f.tiene_promocion,
  }));
}

/**
 * Filtro al mostrar (P2a): de `codigos`, los que hoy son válidos y no caen en
 * las exclusiones del cliente, con lo necesario para dibujarlos. No conserva
 * el orden de `codigos`: lo ordena quien llama por puntaje.
 */
export async function leerVuelosValidos(
  ejecutor: Ejecutor,
  idCliente: string,
  codigos: readonly number[],
): Promise<FilaVueloRecomendable[]> {
  if (codigos.length === 0) {
    return [];
  }
  const filas = await ejecutor.query<FilaVueloRecomendable[]>(
    `SELECT v.codigo_vuelo, v.tipo, v.salida, v.imagen, v.costo_economica, v.costo_primera,
              v.id_ciudad_origen::text AS id_ciudad_origen,
              v.id_ciudad_destino::text AS id_ciudad_destino,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              ${precioVueloSql('v')},
              ${CUPOS_ECONOMICA} AS cupos_economica,
              ${CUPOS_PRIMERA} AS cupos_primera
         FROM vuelo v
         JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
         JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
        WHERE v.codigo_vuelo = ANY($1::int[]) AND ${VALIDO}`,
    [codigos],
  );
  const exclusiones = await leerExclusiones(ejecutor, idCliente);
  return filas.filter(
    (f) =>
      !exclusiones.codigosVueloExcluidos.has(Number(f.codigo_vuelo)) &&
      !exclusiones.rutasExcluidas.has(
        claveRuta(f.id_ciudad_origen, f.id_ciudad_destino),
      ),
  );
}

interface FilaRecomendacion {
  id_recomendacion: string;
  fecha_generacion: Date;
  vista: boolean;
  notificada_por_correo: boolean;
  fecha_notificacion: Date | null;
}

async function conVuelos(
  ejecutor: Ejecutor,
  fila: FilaRecomendacion | undefined,
): Promise<RecomendacionGuardada | null> {
  if (!fila) {
    return null;
  }
  const vuelos = await ejecutor.query<
    { codigo_vuelo: number; puntaje: number }[]
  >(
    `SELECT codigo_vuelo, puntaje FROM recomendacion_vuelo
      WHERE id_recomendacion = $1
      ORDER BY puntaje DESC, codigo_vuelo`,
    [fila.id_recomendacion],
  );
  return {
    id: fila.id_recomendacion,
    fechaGeneracion: new Date(fila.fecha_generacion),
    vista: fila.vista,
    notificadaPorCorreo: fila.notificada_por_correo,
    fechaNotificacion: fila.fecha_notificacion
      ? new Date(fila.fecha_notificacion)
      : null,
    vuelos: vuelos.map((v) => ({
      codigo: Number(v.codigo_vuelo),
      puntaje: Number(v.puntaje),
    })),
  };
}

const COLUMNAS_RECOMENDACION = `id_recomendacion, fecha_generacion, vista,
       notificada_por_correo, fecha_notificacion`;

/** La última recomendación guardada del cliente (la de mayor `fecha_generacion`), sin filtrar sus vuelos. */
export async function leerUltimaRecomendacion(
  ejecutor: Ejecutor,
  idCliente: string,
): Promise<RecomendacionGuardada | null> {
  const filas = await ejecutor.query<FilaRecomendacion[]>(
    `SELECT ${COLUMNAS_RECOMENDACION} FROM recomendacion
      WHERE id_cliente = $1
      ORDER BY fecha_generacion DESC, id_recomendacion DESC
      LIMIT 1`,
    [idCliente],
  );
  return conVuelos(ejecutor, filas[0]);
}

/** La última recomendación que se envió por correo (RC4): su fecha y sus vuelos. */
export async function leerUltimoCorreo(
  ejecutor: Ejecutor,
  idCliente: string,
): Promise<RecomendacionGuardada | null> {
  const filas = await ejecutor.query<FilaRecomendacion[]>(
    `SELECT ${COLUMNAS_RECOMENDACION} FROM recomendacion
      WHERE id_cliente = $1 AND notificada_por_correo
      ORDER BY fecha_notificacion DESC, id_recomendacion DESC
      LIMIT 1`,
    [idCliente],
  );
  return conVuelos(ejecutor, filas[0]);
}

/** P8a: fecha de pago de la reserva pagada más reciente, aunque después se cancelara. */
export async function leerFechaUltimoPago(
  ejecutor: Ejecutor,
  idCliente: string,
): Promise<Date | null> {
  const filas = await ejecutor.query<{ fecha: Date | null }[]>(
    `SELECT max(fecha_pago) AS fecha FROM reserva WHERE id_cliente = $1`,
    [idCliente],
  );
  return filas[0]?.fecha ? new Date(filas[0].fecha) : null;
}
