import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { efectivamenteProgramado } from '../vuelos/dominio/estado-efectivo';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { TAMANO_PAGINA_RESERVAS } from './constantes-reservas';
import { compraCancelableSql } from './dominio/reglas-reserva';
import { PaginaComprasDto } from './dto/compra.dto';

interface FilaCompra {
  id_reserva: string;
  codigo_reserva: string;
  codigo_vuelo: number;
  salida: Date;
  origen: string;
  zona_origen: string;
  destino: string;
  clase: Clase;
  pasajeros: number;
  total: string;
  cancelable: boolean;
}

/** Pestaña Compras de «Mis viajes» (L4, X6): las PAGADA cuyo vuelo sigue por salir. */
@Injectable()
export class ComprasService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * PAGADA del cliente con el vuelo efectivamente PROGRAMADO, de la más reciente
   * a la más antigua por fecha de creación, de 10 en 10. Una sola consulta con
   * `GROUP BY` (sin N+1). Una página fuera de rango trae `elementos` vacío.
   */
  async listar(idCliente: string, pagina = 1): Promise<PaginaComprasDto> {
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total
       FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       WHERE r.id_cliente = $1 AND r.estado = 'PAGADA' AND ${efectivamenteProgramado('v')}`,
      [idCliente],
    );
    const filas: FilaCompra[] = await this.dataSource.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.codigo_vuelo, v.salida,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              min(t.clase) AS clase, count(t.id_tiquete)::int AS pasajeros,
              trunc(sum(t.precio_pagado))::text AS total,
              ${compraCancelableSql('v')} AS cancelable
       FROM reserva r
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = $1 AND r.estado = 'PAGADA' AND ${efectivamenteProgramado('v')}
       GROUP BY r.id_reserva, v.codigo_vuelo, o.id_ciudad, d.id_ciudad
       ORDER BY r.fecha_creacion DESC, r.id_reserva DESC
       LIMIT ${TAMANO_PAGINA_RESERVAS} OFFSET $2`,
      [idCliente, (pagina - 1) * TAMANO_PAGINA_RESERVAS],
    );
    return {
      elementos: filas.map((f) => ({
        id: f.id_reserva,
        codigo: f.codigo_reserva,
        vuelo: {
          codigo: f.codigo_vuelo,
          origen: f.origen,
          destino: f.destino,
          salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
        },
        clase: f.clase,
        pasajeros: f.pasajeros,
        total: f.total,
        cancelable: f.cancelable,
      })),
      total: Number(total),
      pagina,
      tamano: TAMANO_PAGINA_RESERVAS,
    };
  }
}
