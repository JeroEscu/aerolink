import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { DisponibilidadService } from './disponibilidad.service';
import { efectivamenteProgramado } from './dominio/estado-efectivo';
import { horaVuelo } from './dominio/hora-vuelo';
import { ListarVuelosDto } from './dto/listar-vuelos.dto';
import { FilaVueloDto, PaginaVuelosDto } from './dto/pagina-vuelos.dto';

export const TAMANO_PAGINA_VUELOS = 10;
export const MENSAJE_RANGO_FECHAS =
  'La fecha final no puede ser anterior a la inicial.';

interface FilaSql {
  codigo_vuelo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: Date;
  zona_horaria: string;
  estado: EstadoVuelo;
  costo_economica: string;
  costo_primera: string;
  puerta_embarque: string | null;
  promocion: number | null;
  version: number;
}

/** Estado efectivo en SQL (V4). */
const ESTADO_EFECTIVO = `CASE WHEN v.estado = 'PROGRAMADO' AND v.salida <= now() THEN 'REALIZADO' ELSE v.estado END`;

/** Lista de vuelos del administrador (U7, M7, V4, V5, P2). */
@Injectable()
export class ListaVuelosService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
  ) {}

  async listar(consulta: ListarVuelosDto): Promise<PaginaVuelosDto> {
    if (
      consulta.fechaDesde &&
      consulta.fechaHasta &&
      consulta.fechaHasta < consulta.fechaDesde
    ) {
      throw new ErrorApi(400, CODIGOS_ERROR.VALIDACION, MENSAJE_VALIDACION, [
        { campo: 'fechaHasta', mensaje: MENSAJE_RANGO_FECHAS },
      ]);
    }
    const pagina = consulta.pagina ?? 1;
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const parametro = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };

    // Estado efectivo (V4); sin filtro se ocultan los REALIZADO (Clarificación 2).
    switch (consulta.estado) {
      case EstadoVuelo.PROGRAMADO:
        condiciones.push(efectivamenteProgramado('v'));
        break;
      case EstadoVuelo.REALIZADO:
        condiciones.push(
          `(v.estado = 'REALIZADO' OR (v.estado = 'PROGRAMADO' AND v.salida <= now()))`,
        );
        break;
      case EstadoVuelo.CANCELADO:
        condiciones.push(`v.estado = 'CANCELADO'`);
        break;
      default:
        condiciones.push(
          `(v.estado = 'CANCELADO' OR ${efectivamenteProgramado('v')})`,
        );
    }
    if (consulta.tipo) {
      condiciones.push(`v.tipo = ${parametro(consulta.tipo)}`);
    }
    if (consulta.idOrigen) {
      condiciones.push(`v.id_ciudad_origen = ${parametro(consulta.idOrigen)}`);
    }
    if (consulta.idDestino) {
      condiciones.push(
        `v.id_ciudad_destino = ${parametro(consulta.idDestino)}`,
      );
    }
    // Días calendario en la hora del origen (U1).
    const diaLocal = `(v.salida AT TIME ZONE o.zona_horaria)::date`;
    if (consulta.fechaDesde) {
      condiciones.push(
        `${diaLocal} >= ${parametro(consulta.fechaDesde)}::date`,
      );
    }
    if (consulta.fechaHasta) {
      condiciones.push(
        `${diaLocal} <= ${parametro(consulta.fechaHasta)}::date`,
      );
    }
    const donde = condiciones.join(' AND ');
    const desde = `FROM vuelo v
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino`;

    const conteo: { n: string }[] = await this.dataSource.query(
      `SELECT count(*) AS n ${desde} WHERE ${donde}`,
      parametros,
    );
    const total = Number(conteo[0].n);

    const posicion = parametro((pagina - 1) * TAMANO_PAGINA_VUELOS);
    const filas: FilaSql[] = await this.dataSource.query(
      `SELECT v.codigo_vuelo, o.nombre AS origen, d.nombre AS destino, v.tipo, v.salida,
              o.zona_horaria, ${ESTADO_EFECTIVO} AS estado, v.costo_economica, v.costo_primera,
              v.puerta_embarque, v.version, promo.porcentaje AS promocion
       ${desde}
       LEFT JOIN LATERAL (
         SELECT max(p.porcentaje_descuento) AS porcentaje
         FROM promocion p
         WHERE p.codigo_vuelo = v.codigo_vuelo AND p.activa
       ) promo ON true
       WHERE ${donde}
       ORDER BY v.salida ASC, v.codigo_vuelo ASC
       LIMIT ${TAMANO_PAGINA_VUELOS} OFFSET ${posicion}`,
      parametros,
    );

    // Cupos de todos los PROGRAMADO de la página en una sola consulta (M7).
    const programados = filas
      .filter((f) => f.estado === EstadoVuelo.PROGRAMADO)
      .map((f) => f.codigo_vuelo);
    const cupos = await this.disponibilidad.cuposDeVuelos(programados);

    const elementos: FilaVueloDto[] = filas.map((f) => {
      const programado = f.estado === EstadoVuelo.PROGRAMADO;
      const cuposVuelo = cupos.get(f.codigo_vuelo);
      return {
        codigo: f.codigo_vuelo,
        origen: f.origen,
        destino: f.destino,
        tipo: f.tipo,
        salida: horaVuelo(new Date(f.salida), f.zona_horaria, f.origen),
        estado: f.estado,
        costoEconomica: Number(f.costo_economica),
        costoPrimera: Number(f.costo_primera),
        puerta: f.puerta_embarque,
        cupos:
          programado && cuposVuelo
            ? { PRIMERA: cuposVuelo.PRIMERA, ECONOMICA: cuposVuelo.ECONOMICA }
            : null,
        promocion: programado ? f.promocion : null,
        tieneVentas:
          programado && cuposVuelo
            ? this.disponibilidad.hayVentas(cuposVuelo, f.tipo as TipoVuelo)
            : false,
        version: f.version,
      };
    });
    return { elementos, total, pagina, tamano: TAMANO_PAGINA_VUELOS };
  }
}
