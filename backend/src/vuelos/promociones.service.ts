import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { NoticiasService } from '../noticias/noticias.service';
import {
  DisponibilidadService,
  MENSAJE_VUELO_NO_ENCONTRADO,
} from './disponibilidad.service';
import { estadoEfectivo } from './dominio/estado-efectivo';
import { fechaHoraColombia, horaVuelo } from './dominio/hora-vuelo';
import { precioVueloSql } from './dominio/precio';
import { PromocionCreadaDto } from './dto/crear-promocion.dto';
import { PrecioVueloDto } from './dto/precio-vuelo.dto';
import {
  EfectoPromocion,
  PromocionDesactivadaDto,
  PromocionDeVueloDto,
  PromocionesVueloDto,
} from './dto/promociones-vuelo.dto';

export const MENSAJE_PROMOCION_NO_ENCONTRADA = 'No encontramos esa promoción.';
export const MENSAJE_NO_CREAR =
  'No se puede crear la promoción. El vuelo ya no está PROGRAMADO o su salida ya pasó.';
export const MENSAJE_NO_DESACTIVAR =
  'No se puede desactivar la promoción. El vuelo ya no está PROGRAMADO o su salida ya pasó.';
export const MENSAJE_YA_DESACTIVADA = 'Esta promoción ya estaba desactivada.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface FilaVuelo {
  codigo_vuelo: number;
  tipo: string;
  estado: EstadoVuelo;
  salida: Date;
  costo_economica: string;
  costo_primera: string;
  origen: string;
  zona_origen: string;
  destino: string;
  promocion: number | null;
  precio_economica: string;
  precio_primera: string;
}

interface FilaPromocion {
  id_promocion: string;
  porcentaje_descuento: number;
  fecha_creacion: Date;
  activa: boolean;
}

const aPrecio = (f: FilaVuelo): PrecioVueloDto => ({
  porcentaje: f.promocion,
  [Clase.ECONOMICA]: Number(f.precio_economica),
  [Clase.PRIMERA]: Number(f.precio_primera),
});

/** Crear, desactivar y consultar las promociones de un vuelo (HU-13; P1 a P4, V4, V7, V8). */
@Injectable()
export class PromocionesService {
  private readonly logger = new Logger(PromocionesService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly noticias: NoticiasService,
  ) {}

  /**
   * Promociones del vuelo con su efecto y el precio vigente (HU13-V4). Si el
   * vuelo ya no está PROGRAMADO (V4) es solo lectura: sin precio y con las
   * marcadas activas como `VUELO_NO_PROGRAMADO`.
   * @throws ErrorApi 404 si el vuelo no existe.
   */
  async obtener(
    codigo: number,
    ahora: Date = new Date(),
  ): Promise<PromocionesVueloDto> {
    const manager = this.dataSource.manager;
    const v = await this.cargarVuelo(manager, codigo);
    const estado = estadoEfectivo(v, ahora);
    const programado = estado === EstadoVuelo.PROGRAMADO;
    const filas: FilaPromocion[] = await manager.query(
      `SELECT id_promocion, porcentaje_descuento, fecha_creacion, activa
       FROM promocion WHERE codigo_vuelo = $1`,
      [codigo],
    );
    let agotado = false;
    if (programado) {
      const cupos = await this.disponibilidad.cuposDisponibles(codigo, manager);
      agotado = cupos[Clase.ECONOMICA] <= 0 && cupos[Clase.PRIMERA] <= 0;
    }
    return {
      codigo: v.codigo_vuelo,
      estado,
      tipo: v.tipo,
      origen: v.origen,
      destino: v.destino,
      salida: horaVuelo(v.salida, v.zona_origen, v.origen),
      costoEconomica: Number(v.costo_economica),
      costoPrimera: Number(v.costo_primera),
      agotado,
      precio: programado ? aPrecio(v) : null,
      promociones: this.ordenarConEfecto(filas, programado),
    };
  }

  /**
   * En una transacción con el vuelo bloqueado: existe (404) y sigue
   * efectivamente PROGRAMADO (409). Guarda la promoción y su noticia; no toca
   * `vuelo.version` (V7). Después de confirmar avisa por correo (P7).
   */
  async crear(
    codigo: number,
    porcentaje: number,
    ahora: Date = new Date(),
  ): Promise<PromocionCreadaDto> {
    const { creada, aviso } = await this.dataSource.transaction(
      async (manager) => {
        const bloqueado = await this.disponibilidad.bloquearVuelo(
          manager,
          codigo,
        );
        if (estadoEfectivo(bloqueado, ahora) !== EstadoVuelo.PROGRAMADO) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.VUELO_NO_EDITABLE,
            MENSAJE_NO_CREAR,
          );
        }
        const previas: { existe: boolean }[] = await manager.query(
          `SELECT EXISTS (
             SELECT 1 FROM promocion
             WHERE codigo_vuelo = $1 AND activa AND porcentaje_descuento >= $2
           ) AS existe`,
          [codigo, porcentaje],
        );
        const insertada: { id_promocion: string }[] = await manager.query(
          `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento)
           VALUES ($1, $2) RETURNING id_promocion`,
          [codigo, porcentaje],
        );
        const id = insertada[0].id_promocion;
        const v = await this.cargarVuelo(manager, codigo);
        const salida = horaVuelo(v.salida, v.zona_origen, v.origen);
        const datosAviso = {
          idPromocion: id,
          codigoVuelo: codigo,
          origen: v.origen,
          destino: v.destino,
          salida,
          porcentaje,
        };
        await this.noticias.publicarPromocion(manager, datosAviso);
        return {
          aviso: datosAviso,
          creada: {
            id,
            codigo,
            origen: v.origen,
            destino: v.destino,
            salida,
            porcentaje,
            costoEconomica: Number(v.costo_economica),
            costoPrimera: Number(v.costo_primera),
            precio: aPrecio(v),
            aplica: !previas[0].existe,
          },
        };
      },
    );
    try {
      await this.noticias.notificarPromocion(aviso);
    } catch {
      this.logger.error(
        `No se pudo avisar por correo de la promoción del vuelo ${codigo}.`,
      );
    }
    return creada;
  }

  /**
   * En una transacción con el vuelo bloqueado, en este orden: vuelo (404),
   * promoción de ese vuelo (404), estado del vuelo (409) y marca (409). Sin
   * noticia ni correo (P6); no se reactiva (P2).
   */
  async desactivar(
    codigo: number,
    idPromocion: string,
    ahora: Date = new Date(),
  ): Promise<PromocionDesactivadaDto> {
    return this.dataSource.transaction(async (manager) => {
      const bloqueado = await this.disponibilidad.bloquearVuelo(
        manager,
        codigo,
      );
      const filas: { activa: boolean }[] = UUID.test(idPromocion)
        ? await manager.query(
            `SELECT activa FROM promocion
             WHERE id_promocion = $1 AND codigo_vuelo = $2 FOR UPDATE`,
            [idPromocion, codigo],
          )
        : [];
      if (filas.length === 0) {
        throw new ErrorApi(
          404,
          CODIGOS_ERROR.NO_ENCONTRADO,
          MENSAJE_PROMOCION_NO_ENCONTRADA,
        );
      }
      if (estadoEfectivo(bloqueado, ahora) !== EstadoVuelo.PROGRAMADO) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.VUELO_NO_EDITABLE,
          MENSAJE_NO_DESACTIVAR,
        );
      }
      if (!filas[0].activa) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.PROMOCION_DESACTIVADA,
          MENSAJE_YA_DESACTIVADA,
        );
      }
      await manager.query(
        `UPDATE promocion SET activa = false WHERE id_promocion = $1`,
        [idPromocion],
      );
      const v = await this.cargarVuelo(manager, codigo);
      return { id: idPromocion, codigo, precio: aPrecio(v) };
    });
  }

  /** Vuelo con su ruta, sus costos y el precio vigente (`precioVueloSql`). @throws ErrorApi 404. */
  private async cargarVuelo(
    manager: EntityManager,
    codigo: number,
  ): Promise<FilaVuelo> {
    const filas: FilaVuelo[] = await manager.query(
      `SELECT v.codigo_vuelo, v.tipo, v.estado, v.salida, v.costo_economica, v.costo_primera,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              ${precioVueloSql('v')}
       FROM vuelo v
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       WHERE v.codigo_vuelo = $1`,
      [codigo],
    );
    if (filas.length === 0) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_VUELO_NO_ENCONTRADO,
      );
    }
    return { ...filas[0], salida: new Date(filas[0].salida) };
  }

  /**
   * Activas por porcentaje descendente (ante empate, la más antigua), luego
   * desactivadas de la más nueva a la más antigua. La primera activa aplica
   * (P1) si el vuelo está PROGRAMADO.
   */
  private ordenarConEfecto(
    filas: FilaPromocion[],
    programado: boolean,
  ): PromocionDeVueloDto[] {
    const fecha = (f: FilaPromocion) => new Date(f.fecha_creacion).getTime();
    const activas = filas
      .filter((f) => f.activa)
      .sort(
        (a, b) =>
          b.porcentaje_descuento - a.porcentaje_descuento ||
          fecha(a) - fecha(b) ||
          a.id_promocion.localeCompare(b.id_promocion),
      );
    const desactivadas = filas
      .filter((f) => !f.activa)
      .sort(
        (a, b) =>
          fecha(b) - fecha(a) || a.id_promocion.localeCompare(b.id_promocion),
      );
    const efecto = (f: FilaPromocion, indice: number): EfectoPromocion => {
      if (!f.activa) {
        return 'DESACTIVADA';
      }
      if (!programado) {
        return 'VUELO_NO_PROGRAMADO';
      }
      return indice === 0 ? 'APLICA' : 'SIN_EFECTO';
    };
    return [...activas, ...desactivadas].map((f, i) => ({
      id: f.id_promocion,
      porcentaje: f.porcentaje_descuento,
      efecto: efecto(f, i),
      fechaCreacion: fechaHoraColombia(new Date(f.fecha_creacion)),
    }));
  }
}
