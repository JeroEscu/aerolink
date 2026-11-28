import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CUPOS_POR_CLASE } from './constantes-vuelos';
import { CUENTA_COMO_VENTA, cuposClaseSql } from './dominio/cupos';
import {
  enPlazo,
  plazoSolucion,
  sinResolucionSql,
} from './dominio/pendiente-solucion';
import { VentasVueloDto } from './dto/ventas-vuelo.dto';

export const MENSAJE_VUELO_NO_ENCONTRADO = 'No encontramos ese vuelo.';

export type Cupos = Record<Clase, number>;

export type VentasVuelo = VentasVueloDto;

/** Fila bloqueada de un vuelo, con lo que necesitan 008, 010 y 011. */
export interface VueloBloqueado {
  codigoVuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
}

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
      cupos_economica: number;
      cupos_primera: number;
    }[] = await manager.query(
      `SELECT v.codigo_vuelo,
              ${cuposClaseSql('v', Clase.ECONOMICA)} AS cupos_economica,
              ${cuposClaseSql('v', Clase.PRIMERA)} AS cupos_primera
       FROM vuelo v
       WHERE v.codigo_vuelo = ANY($1)`,
      [codigos],
    );
    for (const f of filas) {
      resultado.set(f.codigo_vuelo, {
        [Clase.ECONOMICA]: f.cupos_economica,
        [Clase.PRIMERA]: f.cupos_primera,
      });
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
   * PAGADA, reservas PAGADA con tiquetes sin resolución, reservas RESERVADA
   * vigentes (V5) y si ya no queda tiempo para elegir la solución (E7).
   * @throws ErrorApi 404 si el vuelo no existe.
   */
  async resumenVentas(
    codigo: number,
    manager: EntityManager = this.dataSource.manager,
    ahora: Date = new Date(),
  ): Promise<VentasVuelo> {
    const vuelo: { tipo: TipoVuelo; salida: Date }[] = await manager.query(
      `SELECT tipo, salida FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    if (vuelo.length === 0) {
      throw this.noEncontrado();
    }
    const filas: { pagados: string; sin_pagar: string; pagadas: string }[] =
      await manager.query(
        `SELECT
         (SELECT count(*) FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
          WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA') AS pagados,
         (SELECT count(*) FROM reserva r
          WHERE r.codigo_vuelo = $1 AND r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()) AS sin_pagar,
         (SELECT count(*) FROM reserva r
          WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA' AND ${sinResolucionSql('r')}) AS pagadas`,
        [codigo],
      );
    const plazo = plazoSolucion(new Date(vuelo[0].salida), vuelo[0].tipo);
    return {
      tiquetesPagados: Number(filas[0].pagados),
      reservasSinPagar: Number(filas[0].sin_pagar),
      reservasPagadas: Number(filas[0].pagadas),
      sinVentana: !enPlazo(plazo, ahora),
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

  /**
   * Bloquea un vuelo en modo compartido (`FOR SHARE`, SL4): varios check-in y
   * cambios de silla del mismo vuelo corren a la vez, pero chocan con quien lo
   * bloquea en exclusiva (cancelar compra o el vuelo), que espera a que terminen.
   */
  async bloquearVueloCompartido(
    manager: EntityManager,
    codigo: number,
  ): Promise<VueloBloqueado> {
    const filas: FilaVuelo[] = await manager.query(
      `SELECT codigo_vuelo, tipo, estado, salida, version
       FROM vuelo WHERE codigo_vuelo = $1 FOR SHARE`,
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
