import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CUPOS_POR_CLASE } from './constantes-vuelos';

export const MENSAJE_VUELO_NO_ENCONTRADO = 'No encontramos ese vuelo.';

export type Cupos = Record<Clase, number>;

/** Fila bloqueada de un vuelo, con lo que necesitan 008, 010 y 011. */
export interface VueloBloqueado {
  codigoVuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
}

/**
 * Una reserva cuenta como venta si está PAGADA o RESERVADA con vencimiento
 * futuro (V5). EN_CARRITO, VENCIDA y CANCELADA no cuentan. Es SQL fijo, sin
 * datos del usuario.
 */
const CUENTA_COMO_VENTA = (r: string) =>
  `(${r}.estado = 'PAGADA' OR (${r}.estado = 'RESERVADA' AND ${r}.fecha_vencimiento > now()))`;

interface FilaVuelo {
  codigo_vuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
}

const aVueloBloqueado = (f: FilaVuelo): VueloBloqueado => ({
  codigoVuelo: f.codigo_vuelo,
  tipo: f.tipo,
  estado: f.estado,
  salida: f.salida,
  version: f.version,
});

/**
 * Cupos, ventas y bloqueo de vuelos (M7, V5, V9, T2). Cada método acepta un
 * `EntityManager` para correr dentro de la transacción de quien llama. Se usa
 * SQL parametrizado porque la feature no tiene entidad `Vuelo`.
 */
@Injectable()
export class DisponibilidadService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Cupos libres por clase de varios vuelos en una sola consulta; sin N+1 (U3, U7). */
  async cuposDeVuelos(
    codigos: number[],
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<number, Cupos>> {
    const resultado = new Map<number, Cupos>();
    if (codigos.length === 0) {
      return resultado;
    }
    const filas: {
      codigo_vuelo: number;
      tipo: TipoVuelo;
      clase: Clase | null;
      vendidos: string;
    }[] = await manager.query(
      `SELECT v.codigo_vuelo, v.tipo, t.clase, count(t.id_tiquete) AS vendidos
       FROM vuelo v
       LEFT JOIN reserva r ON r.codigo_vuelo = v.codigo_vuelo AND ${CUENTA_COMO_VENTA('r')}
       LEFT JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE v.codigo_vuelo = ANY($1)
       GROUP BY v.codigo_vuelo, v.tipo, t.clase`,
      [codigos],
    );
    for (const f of filas) {
      let cupos = resultado.get(f.codigo_vuelo);
      if (!cupos) {
        cupos = { ...CUPOS_POR_CLASE[f.tipo] };
        resultado.set(f.codigo_vuelo, cupos);
      }
      if (f.clase) {
        cupos[f.clase] -= Number(f.vendidos);
      }
    }
    return resultado;
  }

  /**
   * Deduce `tieneVentas` de los cupos de la lista, sin otra consulta: los cupos
   * restan exactamente los tiquetes que cuentan como venta (V5), así que hay
   * ventas si algún cupo es menor que la capacidad de su clase.
   */
  hayVentas(cupos: Cupos, tipo: TipoVuelo): boolean {
    return (Object.keys(CUPOS_POR_CLASE[tipo]) as Clase[]).some(
      (clase) => cupos[clase] < CUPOS_POR_CLASE[tipo][clase],
    );
  }

  /** @throws ErrorApi 404 si el vuelo no existe. */
  async cuposDisponibles(
    codigo: number,
    manager?: EntityManager,
  ): Promise<Cupos> {
    const cupos = (await this.cuposDeVuelos([codigo], manager)).get(codigo);
    if (!cupos) {
      throw this.noEncontrado();
    }
    return cupos;
  }

  /** Verdadero si algún tiquete del vuelo cuenta como venta (V5). */
  async tieneVentas(
    codigo: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<boolean> {
    const filas: { existe: boolean }[] = await manager.query(
      `SELECT EXISTS (
         SELECT 1 FROM reserva r
         JOIN tiquete t ON t.id_reserva = r.id_reserva
         WHERE r.codigo_vuelo = $1 AND ${CUENTA_COMO_VENTA('r')}
       ) AS existe`,
      [codigo],
    );
    return filas[0].existe;
  }

  /**
   * Conteos para el diálogo de fuerza mayor (HU11-V2): tiquetes de reservas
   * PAGADA y reservas RESERVADA vigentes (V5).
   * @throws ErrorApi 404 si el vuelo no existe.
   */
  async resumenVentas(
    codigo: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<{ tiquetesPagados: number; reservasSinPagar: number }> {
    const existe: unknown[] = await manager.query(
      `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    if (existe.length === 0) {
      throw this.noEncontrado();
    }
    const filas: { pagados: string; sin_pagar: string }[] = await manager.query(
      `SELECT
         (SELECT count(*) FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
          WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA') AS pagados,
         (SELECT count(*) FROM reserva r
          WHERE r.codigo_vuelo = $1 AND r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()) AS sin_pagar`,
      [codigo],
    );
    return {
      tiquetesPagados: Number(filas[0].pagados),
      reservasSinPagar: Number(filas[0].sin_pagar),
    };
  }

  /**
   * Bloquea la fila del vuelo (`FOR UPDATE`) dentro de la transacción de `manager`.
   * @throws ErrorApi 404 si el vuelo no existe.
   */
  async bloquearVuelo(
    manager: EntityManager,
    codigo: number,
  ): Promise<VueloBloqueado> {
    const filas: FilaVuelo[] = await manager.query(
      `SELECT codigo_vuelo, tipo, estado, salida, version
       FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
      [codigo],
    );
    if (filas.length === 0) {
      throw this.noEncontrado();
    }
    return aVueloBloqueado(filas[0]);
  }

  /** Bloquea varios vuelos en orden ascendente de código para evitar interbloqueos (V9). */
  async bloquearVuelos(
    manager: EntityManager,
    codigos: number[],
  ): Promise<VueloBloqueado[]> {
    const filas: FilaVuelo[] = await manager.query(
      `SELECT codigo_vuelo, tipo, estado, salida, version
       FROM vuelo WHERE codigo_vuelo = ANY($1)
       ORDER BY codigo_vuelo FOR UPDATE`,
      [codigos],
    );
    return filas.map(aVueloBloqueado);
  }

  private noEncontrado(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_VUELO_NO_ENCONTRADO,
    );
  }
}
