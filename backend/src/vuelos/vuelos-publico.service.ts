import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import {
  DisponibilidadService,
  MENSAJE_VUELO_NO_ENCONTRADO,
} from './disponibilidad.service';
import {
  efectivamenteProgramado,
  visibleSegunU2,
} from './dominio/estado-efectivo';
import { horaVuelo } from './dominio/hora-vuelo';
import { cuposClaseSql } from './dominio/cupos';
import { precioVueloSql } from './dominio/precio';
import { FichaVueloDto } from './dto/ficha-vuelo.dto';
import { VueloDestacadoDto } from './dto/vuelo-destacado.dto';

/** Cuántos vuelos muestra el inicio (P8). */
export const CANTIDAD_DESTACADOS = 6;

const CODIGO_VALIDO = /^\d{1,9}$/;

interface FilaVuelo {
  codigo_vuelo: number;
  tipo: string;
  estado: EstadoVuelo;
  salida: Date;
  llegada: Date;
  duracion_minutos: number;
  costo_economica: string;
  costo_primera: string;
  imagen: string | null;
  origen: string;
  zona_origen: string;
  destino: string;
  zona_destino: string;
  visible?: boolean;
  promocion: number | null;
  precio_economica: string;
  precio_primera: string;
  cupos_economica?: number;
  cupos_primera?: number;
}

const DESDE = `FROM vuelo v
  JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
  JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino`;

const COLUMNAS = `v.codigo_vuelo, v.tipo, v.estado, v.salida, v.llegada, v.duracion_minutos,
  v.costo_economica, v.costo_primera, v.imagen,
  o.nombre AS origen, o.zona_horaria AS zona_origen,
  d.nombre AS destino, d.zona_horaria AS zona_destino,
  ${precioVueloSql('v')}`;

/** Consultas públicas de vuelos: inicio y ficha (RF-38, U2, U10, V4). */
@Injectable()
export class VuelosPublicoService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly almacenamiento: AlmacenamientoService,
  ) {}

  /**
   * Los vuelos PROGRAMADO visibles con cupo en al menos una clase, de mayor
   * código, hasta 6 (P8, O6). El filtro va antes del LIMIT: un agotado no deja
   * huecos. «Desde» es la económica si tiene cupo y, si no, la primera.
   */
  async destacados(): Promise<VueloDestacadoDto[]> {
    const economica = cuposClaseSql('v', Clase.ECONOMICA);
    const primera = cuposClaseSql('v', Clase.PRIMERA);
    const filas: FilaVuelo[] = await this.dataSource.query(
      `SELECT ${COLUMNAS},
              ${economica} AS cupos_economica,
              ${primera} AS cupos_primera
       ${DESDE}
       WHERE ${efectivamenteProgramado('v')} AND ${visibleSegunU2('v')}
         AND (${economica} > 0 OR ${primera} > 0)
       ORDER BY v.codigo_vuelo DESC
       LIMIT ${CANTIDAD_DESTACADOS}`,
    );
    return filas.map((f) => {
      const conEconomica = (f.cupos_economica ?? 0) > 0;
      return {
        codigo: f.codigo_vuelo,
        tipo: f.tipo,
        origen: f.origen,
        destino: f.destino,
        salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
        costoDesde: Number(conEconomica ? f.costo_economica : f.costo_primera),
        promocion: f.promocion,
        precioDesde: Number(
          conEconomica ? f.precio_economica : f.precio_primera,
        ),
        imagenUrl: this.almacenamiento.urlImagenVuelo(f.imagen, f.destino),
      };
    });
  }

  /**
   * Ficha de un vuelo en cualquier estado (U10). CANCELADO y REALIZADO no llevan
   * costos ni cupos (Clarificación 3).
   * @throws ErrorApi 404 si el código no es numérico o no existe.
   */
  async ficha(codigo: string): Promise<FichaVueloDto> {
    if (!CODIGO_VALIDO.test(codigo)) {
      throw this.noEncontrado();
    }
    const filas: FilaVuelo[] = await this.dataSource.query(
      `SELECT ${COLUMNAS},
              (${efectivamenteProgramado('v')} AND ${visibleSegunU2('v')}) AS visible,
              (v.salida <= now()) AS pasado
       ${DESDE} WHERE v.codigo_vuelo = $1`,
      [Number(codigo)],
    );
    if (filas.length === 0) {
      throw this.noEncontrado();
    }
    const f = filas[0] as FilaVuelo & { pasado: boolean };
    const efectivo =
      f.estado === EstadoVuelo.PROGRAMADO && f.pasado
        ? EstadoVuelo.REALIZADO
        : f.estado;
    const programado = efectivo === EstadoVuelo.PROGRAMADO;

    let clases: FichaVueloDto['clases'] = null;
    let agotado = false;
    if (programado) {
      const cupos = await this.disponibilidad.cuposDisponibles(f.codigo_vuelo);
      clases = {
        ECONOMICA: {
          costo: Number(f.costo_economica),
          precio: Number(f.precio_economica),
          cupos: cupos[Clase.ECONOMICA],
        },
        PRIMERA: {
          costo: Number(f.costo_primera),
          precio: Number(f.precio_primera),
          cupos: cupos[Clase.PRIMERA],
        },
      };
      agotado = cupos[Clase.ECONOMICA] <= 0 && cupos[Clase.PRIMERA] <= 0;
    }
    return {
      codigo: f.codigo_vuelo,
      estado: efectivo,
      tipo: f.tipo,
      origen: f.origen,
      destino: f.destino,
      salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
      llegada: horaVuelo(new Date(f.llegada), f.zona_destino, f.destino),
      duracionMinutos: f.duracion_minutos,
      imagenUrl: this.almacenamiento.urlImagenVuelo(f.imagen, f.destino),
      visible: programado && f.visible === true,
      agotado,
      promocion: programado ? f.promocion : null,
      clases,
    };
  }

  private noEncontrado(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_VUELO_NO_ENCONTRADO,
    );
  }
}
