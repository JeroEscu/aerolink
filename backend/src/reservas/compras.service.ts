import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoReserva } from '../common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { etiquetaSilla } from '../check-in/dominio/cabina';
import { estadoCheckinEnLista } from '../check-in/dominio/check-in-en-lista';
import {
  estadoCheckinCompra,
  ventanaCheckin,
} from '../check-in/dominio/elegibilidad';
import { efectivamenteProgramado } from '../vuelos/dominio/estado-efectivo';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  pendienteVigenteSql,
  plazoSolucionSql,
} from '../vuelos/dominio/pendiente-solucion';
import { TAMANO_PAGINA_RESERVAS } from './constantes-reservas';
import { compraCancelableSql } from './dominio/reglas-reserva';
import { CheckinCompraDto, PaginaComprasDto } from './dto/compra.dto';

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
  etiqueta: 'PAGADA' | 'ELIGE_SOLUCION';
  plazo_solucion: Date | null;
  tipo_vuelo: TipoVuelo;
  estado_vuelo: EstadoVuelo;
  ahora: Date;
}

interface FilaTiqueteLista {
  id_reserva: string;
  id_tiquete: string;
  nombres: string;
  apellidos: string;
  numero_silla: number | null;
  hecho: boolean;
}

/** Compras: PAGADA por salir, o pendiente de solución con el plazo vigente (020). */
const filtroCompras = `r.estado = 'PAGADA' AND (${efectivamenteProgramado('v')} OR ${pendienteVigenteSql('r', 'v')})`;

/**
 * Pestaña Compras de «Mis viajes» (L4, X6): las PAGADA cuyo vuelo sigue por
 * salir y las pendientes de solución con el plazo vigente (020).
 */
@Injectable()
export class ComprasService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * PAGADA del cliente con el vuelo efectivamente PROGRAMADO, o pendiente de
   * solución con plazo vigente. Primero las pendientes, por plazo más cercano;
   * luego las demás de la más reciente a la más antigua por fecha de creación,
   * de 10 en 10. Una sola consulta con `GROUP BY` (sin N+1). Una página fuera de
   * rango trae `elementos` vacío.
   */
  async listar(idCliente: string, pagina = 1): Promise<PaginaComprasDto> {
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total
       FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       WHERE r.id_cliente = $1 AND ${filtroCompras}`,
      [idCliente],
    );
    const filas: FilaCompra[] = await this.dataSource.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.codigo_vuelo, v.salida,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              min(t.clase) AS clase, count(t.id_tiquete)::int AS pasajeros,
              trunc(sum(t.precio_pagado))::text AS total,
              (${compraCancelableSql('v')} AND NOT ${pendienteVigenteSql('r', 'v')}) AS cancelable,
              (CASE WHEN ${pendienteVigenteSql('r', 'v')} THEN 'ELIGE_SOLUCION' ELSE 'PAGADA' END) AS etiqueta,
              (CASE WHEN ${pendienteVigenteSql('r', 'v')} THEN ${plazoSolucionSql('v')} END) AS plazo_solucion,
              v.tipo AS tipo_vuelo, v.estado AS estado_vuelo, now() AS ahora
       FROM reserva r
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = $1 AND ${filtroCompras}
       GROUP BY r.id_reserva, v.codigo_vuelo, o.id_ciudad, d.id_ciudad
       ORDER BY ${pendienteVigenteSql('r', 'v')} DESC,
                (CASE WHEN ${pendienteVigenteSql('r', 'v')} THEN ${plazoSolucionSql('v')} END) ASC NULLS LAST,
                r.fecha_creacion DESC, r.id_reserva DESC
       LIMIT ${TAMANO_PAGINA_RESERVAS} OFFSET $2`,
      [idCliente, (pagina - 1) * TAMANO_PAGINA_RESERVAS],
    );
    const tiquetes = await this.tiquetesDeLasCompras(
      filas.map((f) => f.id_reserva),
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
        etiqueta: f.etiqueta,
        plazoSolucion: f.plazo_solucion
          ? new Date(f.plazo_solucion).toISOString()
          : null,
        checkin: this.checkinDe(f, tiquetes.get(f.id_reserva) ?? []),
      })),
      total: Number(total),
      pagina,
      tamano: TAMANO_PAGINA_RESERVAS,
    };
  }

  /** Los tiquetes de las compras de la página, con su silla y si ya hicieron el check-in (una sola consulta). */
  private async tiquetesDeLasCompras(
    idsReserva: string[],
  ): Promise<Map<string, FilaTiqueteLista[]>> {
    const porCompra = new Map<string, FilaTiqueteLista[]>();
    if (idsReserva.length === 0) {
      return porCompra;
    }
    const filas: FilaTiqueteLista[] = await this.dataSource.query(
      `SELECT t.id_reserva, t.id_tiquete, vj.nombres, vj.apellidos, s.numero AS numero_silla,
              EXISTS (SELECT 1 FROM checkin c
                      WHERE c.id_tiquete = t.id_tiquete AND c.estado = 'CONFIRMADO') AS hecho
       FROM tiquete t
       JOIN viajero vj ON vj.id_viajero = t.id_viajero
       LEFT JOIN silla s ON s.id_silla = t.id_silla
       WHERE t.id_reserva = ANY($1)
       ORDER BY vj.nombres, vj.apellidos, t.id_tiquete`,
      [idsReserva],
    );
    for (const f of filas) {
      porCompra.set(f.id_reserva, [...(porCompra.get(f.id_reserva) ?? []), f]);
    }
    return porCompra;
  }

  /** Estado del check-in de la compra (CK2, CK5) con la regla única de `check-in/dominio`. */
  private checkinDe(
    f: FilaCompra,
    tiquetes: FilaTiqueteLista[],
  ): CheckinCompraDto {
    const salida = new Date(f.salida);
    const estado = estadoCheckinCompra(
      {
        estadoReserva: EstadoReserva.PAGADA,
        pagada: true,
        estadoVuelo: f.estado_vuelo,
        tipoVuelo: f.tipo_vuelo,
        salida,
        todosHechos: tiquetes.length > 0 && tiquetes.every((t) => t.hecho),
      },
      new Date(f.ahora),
    );
    const enLista = estadoCheckinEnLista(estado);
    const hechos = tiquetes.filter((t) => t.hecho && t.numero_silla !== null);
    return {
      estado: enLista,
      apertura:
        enLista === 'NO_HABILITADO'
          ? horaVuelo(
              ventanaCheckin(salida, f.tipo_vuelo).apertura,
              f.zona_origen,
              f.origen,
            )
          : null,
      conCheckin: tiquetes.some((t) => t.hecho),
      pasabordos: hechos.map((t) => ({
        idTiquete: t.id_tiquete,
        nombre: `${t.nombres} ${t.apellidos}`,
        silla: etiquetaSilla(f.tipo_vuelo, t.numero_silla as number),
      })),
    };
  }
}
