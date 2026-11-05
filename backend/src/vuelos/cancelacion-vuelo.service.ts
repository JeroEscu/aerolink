import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { VueloCanceladoDto } from './dto/cancelar-vuelo.dto';
import { VentasVueloDto } from './dto/ventas-vuelo.dto';
import { DisponibilidadService } from './disponibilidad.service';
import { estadoEfectivo } from './dominio/estado-efectivo';
import {
  MENSAJE_VUELO_MODIFICADO,
  MENSAJE_VUELO_NO_EDITABLE,
} from './edicion-vuelo.service';

export const MENSAJE_CANCELAR_CON_VENTAS =
  'Este vuelo tiene ventas o reservas vigentes. Usa «Cancelar por fuerza mayor».';

/** Cancelación de un vuelo sin ventas (CU-12, V4, V5, V7, V8). */
@Injectable()
export class CancelacionVueloService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
  ) {}

  /**
   * En una transacción con el vuelo bloqueado: versión, estado efectivo y
   * ventas, en ese orden. Desactiva las promociones; no crea noticia ni correo.
   */
  async cancelar(
    codigo: number,
    version: number,
    ahora: Date = new Date(),
  ): Promise<VueloCanceladoDto> {
    return this.dataSource.transaction(async (manager) => {
      const v = await this.disponibilidad.bloquearVuelo(manager, codigo);
      if (v.version !== version) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.VUELO_MODIFICADO,
          MENSAJE_VUELO_MODIFICADO,
        );
      }
      if (estadoEfectivo(v, ahora) !== EstadoVuelo.PROGRAMADO) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.VUELO_NO_EDITABLE,
          MENSAJE_VUELO_NO_EDITABLE,
        );
      }
      if (await this.disponibilidad.tieneVentas(codigo, manager)) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.VUELO_CON_VENTAS,
          MENSAJE_CANCELAR_CON_VENTAS,
        );
      }
      await manager.query(
        `UPDATE vuelo SET estado = $1, version = version + 1 WHERE codigo_vuelo = $2`,
        [EstadoVuelo.CANCELADO, codigo],
      );
      // En pg, un UPDATE ... RETURNING con TypeORM devuelve [filas, cantidad].
      const resultado: [unknown[], number] = await manager.query(
        `UPDATE promocion SET activa = false
         WHERE codigo_vuelo = $1 AND activa RETURNING id_promocion`,
        [codigo],
      );
      const desactivadas = resultado[1];
      return {
        codigo,
        estado: EstadoVuelo.CANCELADO,
        version: v.version + 1,
        promocionesDesactivadas: desactivadas,
      };
    });
  }

  /** Conteos de ventas para el diálogo de fuerza mayor. @throws ErrorApi 404. */
  ventas(codigo: number): Promise<VentasVueloDto> {
    return this.disponibilidad.resumenVentas(codigo);
  }
}
