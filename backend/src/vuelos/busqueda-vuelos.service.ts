import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Clase } from '../common/enums/clase.enum';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TAMANO_PAGINA_BUSQUEDA } from './constantes-vuelos';
import { cuposClaseSql } from './dominio/cupos';
import {
  efectivamenteProgramado,
  visibleSegunU2,
} from './dominio/estado-efectivo';
import { horaVuelo } from './dominio/hora-vuelo';
import {
  fechaEnHorizonte,
  limiteHorizonte,
  MENSAJE_FECHA_FUERA_DE_HORIZONTE,
} from './dominio/horizonte';
import { precioVueloSql } from './dominio/precio';
import {
  BuscarVuelosDto,
  OrdenBusqueda,
  TipoViaje,
} from './dto/buscar-vuelos.dto';
import {
  PaginaBusquedaDto,
  ResultadoBusquedaDto,
} from './dto/pagina-busqueda.dto';
import { RegistroBusquedasService } from './registro-busquedas.service';

export const MENSAJE_RANGO_FECHAS_BUSQUEDA =
  'La fecha final no puede ser anterior a la inicial.';
export const MENSAJE_RANGO_PRECIOS_BUSQUEDA =
  'El precio mínimo no puede ser mayor que el máximo.';
export const MENSAJE_RANGO_HORAS_BUSQUEDA =
  'La hora final no puede ser anterior a la inicial.';

export const MENSAJE_VIAJE_UN_DIA = 'La fecha del viaje es un solo día.';
export const MENSAJE_ORIGEN_OBLIGATORIO = 'Elige el origen.';
export const MENSAJE_DESTINO_OBLIGATORIO = 'Elige el destino.';
export const MENSAJE_DESTINO_IGUAL_ORIGEN =
  'El destino debe ser distinto del origen.';
export const MENSAJE_ELEGIDO_SOLO_PASAJEROS =
  'La comprobación de un vuelo elegido solo admite pasajeros.';
export const MENSAJE_REGRESO_OBLIGATORIO =
  'La fecha de regreso es obligatoria en ida y vuelta.';
export const MENSAJE_REGRESO_ANTERIOR =
  'La fecha de regreso no puede ser anterior a la de ida.';
export const MENSAJE_REGRESO_SIN_TIPO_VIAJE =
  'La fecha de regreso solo se usa en ida y vuelta.';
export const MENSAJE_REGRESO_DE_COMBINADO =
  'El regreso de un vuelo no se combina con origen, destino ni tipo de viaje.';
export const MENSAJE_REGRESO_DE_INEXISTENTE = 'No encontramos el vuelo de ida.';

interface FilaVueloIda {
  id_ciudad_origen: string;
  id_ciudad_destino: string;
  llegada: Date;
}

/**
 * Orden de los resultados: tabla fija en código, nunca texto del usuario
 * (SEG-2). Todos terminan con salida y código ascendentes (Clarificación 4).
 */
export const ORDEN_SQL = (precio: string): Record<OrdenBusqueda, string> => ({
  [OrdenBusqueda.SALIDA]: 'salida ASC, codigo_vuelo ASC',
  [OrdenBusqueda.PRECIO_ASC]: `${precio} ASC, salida ASC, codigo_vuelo ASC`,
  [OrdenBusqueda.PRECIO_DESC]: `${precio} DESC, salida ASC, codigo_vuelo ASC`,
});

interface FilaBusqueda {
  codigo_vuelo: number;
  tipo: string;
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
  promocion: number | null;
  precio_economica: string;
  precio_primera: string;
  cupos_economica: number;
  cupos_primera: number;
}

/**
 * Búsqueda pública de vuelos (CU-16, U1, U2, U3, U5). Una sola consulta SQL
 * parametrizada con visibilidad, cupos, precio final, orden y páginas.
 */
@Injectable()
export class BusquedaVuelosService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
    private readonly registro: RegistroBusquedasService,
  ) {}

  /**
   * @throws ErrorApi 400 si la fecha o la hora final es anterior a la inicial.
   */
  async buscar(
    consulta: BuscarVuelosDto,
    usuario?: UsuarioAutenticado,
    ahora: Date = new Date(),
  ): Promise<PaginaBusquedaDto> {
    this.validarRangos(consulta, ahora);

    const pagina = consulta.pagina ?? 1;
    const tamano = consulta.tamano ?? TAMANO_PAGINA_BUSQUEDA;
    const pasajeros = consulta.pasajeros ?? 1;
    const clase = consulta.clase;

    const parametros: unknown[] = [];
    const parametro = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };

    // Dentro del CTE: criterios que se resuelven con columnas de `vuelo` y de las ciudades.
    const candidatos: string[] = [
      efectivamenteProgramado('v'),
      visibleSegunU2('v'),
    ];
    if (consulta.origen) {
      candidatos.push(`v.id_ciudad_origen = ${parametro(consulta.origen)}`);
    }
    if (consulta.destino) {
      candidatos.push(`v.id_ciudad_destino = ${parametro(consulta.destino)}`);
    }
    // Días y horas locales del origen (M2, U1): límites incluidos.
    const salidaLocal = `(v.salida AT TIME ZONE o.zona_horaria)`;
    if (consulta.regresoDe !== undefined) {
      const ida = await this.leerVueloDeIda(consulta.regresoDe);
      // Sin fechas también respeta el horizonte de U13 (hoy + 365, U15).
      candidatos.push(
        `v.id_ciudad_origen = ${parametro(ida.id_ciudad_destino)}`,
        `v.id_ciudad_destino = ${parametro(ida.id_ciudad_origen)}`,
        `v.salida > ${parametro(ida.llegada)}::timestamptz`,
        `${salidaLocal}::date <= ${parametro(limiteHorizonte(ahora))}::date`,
      );
    }
    if (consulta.elegido !== undefined) {
      candidatos.push(`v.codigo_vuelo = ${parametro(consulta.elegido)}`);
    }
    if (consulta.tipo) {
      candidatos.push(`v.tipo = ${parametro(consulta.tipo)}`);
    }
    if (consulta.codigo !== undefined) {
      candidatos.push(`v.codigo_vuelo = ${parametro(consulta.codigo)}`);
    }
    if (consulta.fechaDesde) {
      candidatos.push(
        `${salidaLocal}::date >= ${parametro(consulta.fechaDesde)}::date`,
      );
    }
    if (consulta.fechaHasta) {
      candidatos.push(
        `${salidaLocal}::date <= ${parametro(consulta.fechaHasta)}::date`,
      );
    }
    if (consulta.horaDesde) {
      candidatos.push(
        `${salidaLocal}::time >= ${parametro(consulta.horaDesde)}::time`,
      );
    }
    if (consulta.horaHasta) {
      candidatos.push(
        `${salidaLocal}::time <= ${parametro(consulta.horaHasta)}::time`,
      );
    }
    if (consulta.duracionMaxima !== undefined) {
      candidatos.push(
        `v.duracion_minutos <= ${parametro(consulta.duracionMaxima * 60)}::int`,
      );
    }

    const cte = `WITH candidatos AS (
      SELECT v.codigo_vuelo, v.tipo, v.salida, v.llegada, v.duracion_minutos,
             v.costo_economica, v.costo_primera, v.imagen,
             o.nombre AS origen, o.zona_horaria AS zona_origen,
             d.nombre AS destino, d.zona_horaria AS zona_destino,
             ${precioVueloSql('v')},
             ${cuposClaseSql('v', Clase.ECONOMICA)} AS cupos_economica,
             ${cuposClaseSql('v', Clase.PRIMERA)} AS cupos_primera
      FROM vuelo v
      JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
      JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
      WHERE ${candidatos.join('\n        AND ')}
    )`;

    // Fuera del CTE: cupos para los pasajeros pedidos (siempre filtran) y precio final.
    const columnaPrecio =
      clase === Clase.PRIMERA ? 'precio_primera' : 'precio_economica';
    const p = parametro(pasajeros);
    const filtros: string[] = [
      clase === Clase.PRIMERA
        ? `cupos_primera >= ${p}::int`
        : clase === Clase.ECONOMICA
          ? `cupos_economica >= ${p}::int`
          : `(cupos_economica >= ${p}::int OR cupos_primera >= ${p}::int)`,
    ];
    if (consulta.precioMinimo !== undefined) {
      filtros.push(
        `${columnaPrecio} >= ${parametro(consulta.precioMinimo)}::numeric`,
      );
    }
    if (consulta.precioMaximo !== undefined) {
      filtros.push(
        `${columnaPrecio} <= ${parametro(consulta.precioMaximo)}::numeric`,
      );
    }
    const donde = filtros.join(' AND ');

    const conteo: { n: string }[] = await this.dataSource.query(
      `${cte} SELECT count(*) AS n FROM candidatos WHERE ${donde}`,
      [...parametros],
    );
    const total = Number(conteo[0].n);

    const orden =
      ORDEN_SQL(columnaPrecio)[consulta.orden ?? OrdenBusqueda.SALIDA];
    const limite = parametro(tamano);
    const desplazamiento = parametro((pagina - 1) * tamano);
    const filas: FilaBusqueda[] = await this.dataSource.query(
      `${cte} SELECT * FROM candidatos WHERE ${donde}
       ORDER BY ${orden} LIMIT ${limite}::int OFFSET ${desplazamiento}::int`,
      [...parametros],
    );

    // Solo un cliente ACTIVO guarda sus búsquedas (U6); el registro nunca lanza
    // y descarta la lista de regreso y la comprobación del vuelo elegido (U15).
    if (
      usuario?.tipo === TipoUsuario.CLIENTE &&
      usuario.estado === EstadoUsuario.ACTIVO
    ) {
      await this.registro.registrar(usuario.id, consulta);
    }

    return {
      elementos: filas.map((f) => this.aDto(f)),
      total,
      pagina,
      tamano,
    };
  }

  private validarRangos(consulta: BuscarVuelosDto, ahora: Date): void {
    const campos: ErrorCampo[] = [];
    for (const campo of ['fechaDesde', 'fechaHasta'] as const) {
      const fecha = consulta[campo];
      if (fecha && !fechaEnHorizonte(fecha, ahora)) {
        campos.push({ campo, mensaje: MENSAJE_FECHA_FUERA_DE_HORIZONTE });
      }
    }
    if (
      consulta.fechaDesde &&
      consulta.fechaHasta &&
      consulta.fechaHasta < consulta.fechaDesde &&
      !campos.some((c) => c.campo === 'fechaHasta')
    ) {
      campos.push({
        campo: 'fechaHasta',
        mensaje: MENSAJE_RANGO_FECHAS_BUSQUEDA,
      });
    }
    if (
      consulta.horaDesde &&
      consulta.horaHasta &&
      consulta.horaHasta < consulta.horaDesde
    ) {
      campos.push({
        campo: 'horaHasta',
        mensaje: MENSAJE_RANGO_HORAS_BUSQUEDA,
      });
    }
    if (
      consulta.precioMinimo !== undefined &&
      consulta.precioMaximo !== undefined &&
      consulta.precioMinimo > consulta.precioMaximo
    ) {
      campos.push({
        campo: 'precioMinimo',
        mensaje: MENSAJE_RANGO_PRECIOS_BUSQUEDA,
      });
    }
    this.validarElegido(consulta, campos);
    this.validarTipoViaje(consulta, ahora, campos);
    if (campos.length > 0) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        MENSAJE_VALIDACION,
        campos,
      );
    }
  }

  /**
   * Reglas del flujo 1 (U12, U15): con `tipoViaje`, día exacto, origen y destino
   * distintos; `fechaRegreso` solo en ida y vuelta. Un error como máximo por campo.
   */
  private validarTipoViaje(
    consulta: BuscarVuelosDto,
    ahora: Date,
    campos: ErrorCampo[],
  ): void {
    // Con `elegido` manda su propio error: no se repiten los del tipo de viaje.
    if (consulta.elegido !== undefined) {
      return;
    }
    const agregar = (campo: string, mensaje: string): void => {
      if (!campos.some((c) => c.campo === campo)) {
        campos.push({ campo, mensaje });
      }
    };

    if (consulta.tipoViaje) {
      if (
        !consulta.fechaDesde ||
        !consulta.fechaHasta ||
        consulta.fechaDesde !== consulta.fechaHasta
      ) {
        agregar('fechaDesde', MENSAJE_VIAJE_UN_DIA);
      }
      if (!consulta.origen) {
        agregar('origen', MENSAJE_ORIGEN_OBLIGATORIO);
      }
      if (!consulta.destino) {
        agregar('destino', MENSAJE_DESTINO_OBLIGATORIO);
      } else if (
        consulta.origen &&
        consulta.origen.toLowerCase() === consulta.destino.toLowerCase()
      ) {
        agregar('destino', MENSAJE_DESTINO_IGUAL_ORIGEN);
      }
      if (consulta.tipoViaje === TipoViaje.IDA_Y_VUELTA) {
        if (!consulta.fechaRegreso) {
          agregar('fechaRegreso', MENSAJE_REGRESO_OBLIGATORIO);
        }
      } else if (consulta.fechaRegreso) {
        agregar('fechaRegreso', MENSAJE_REGRESO_SIN_TIPO_VIAJE);
      }
    } else if (consulta.fechaRegreso) {
      agregar('fechaRegreso', MENSAJE_REGRESO_SIN_TIPO_VIAJE);
    }

    if (consulta.fechaRegreso) {
      if (!fechaEnHorizonte(consulta.fechaRegreso, ahora)) {
        agregar('fechaRegreso', MENSAJE_FECHA_FUERA_DE_HORIZONTE);
      } else if (
        consulta.fechaDesde &&
        consulta.fechaRegreso < consulta.fechaDesde
      ) {
        agregar('fechaRegreso', MENSAJE_REGRESO_ANTERIOR);
      }
    }

    if (
      consulta.regresoDe !== undefined &&
      (consulta.origen || consulta.destino || consulta.tipoViaje)
    ) {
      agregar('regresoDe', MENSAJE_REGRESO_DE_COMBINADO);
    }
  }

  /** `elegido` solo se combina con pasajeros y con la paginación (U15). */
  private validarElegido(
    consulta: BuscarVuelosDto,
    campos: ErrorCampo[],
  ): void {
    if (consulta.elegido === undefined) {
      return;
    }
    const otros: (keyof BuscarVuelosDto)[] = [
      'origen',
      'destino',
      'fechaDesde',
      'fechaHasta',
      'horaDesde',
      'horaHasta',
      'precioMinimo',
      'precioMaximo',
      'clase',
      'tipo',
      'duracionMaxima',
      'codigo',
      'tipoViaje',
      'fechaRegreso',
      'regresoDe',
    ];
    if (otros.some((clave) => consulta[clave] !== undefined)) {
      campos.push({
        campo: 'elegido',
        mensaje: MENSAJE_ELEGIDO_SOLO_PASAJEROS,
      });
    }
  }

  /**
   * Vuelo de ida de `regresoDe` (en cualquier estado): el regreso invierte su
   * ruta y sale estrictamente después de su llegada (U12).
   * @throws ErrorApi 400 si el código no existe.
   */
  private async leerVueloDeIda(codigo: number): Promise<FilaVueloIda> {
    const filas: FilaVueloIda[] = await this.dataSource.query(
      `SELECT id_ciudad_origen, id_ciudad_destino, llegada
       FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    if (filas.length === 0) {
      throw new ErrorApi(400, CODIGOS_ERROR.VALIDACION, MENSAJE_VALIDACION, [
        { campo: 'regresoDe', mensaje: MENSAJE_REGRESO_DE_INEXISTENTE },
      ]);
    }
    return filas[0];
  }

  private aDto(f: FilaBusqueda): ResultadoBusquedaDto {
    return {
      codigo: f.codigo_vuelo,
      tipo: f.tipo,
      origen: f.origen,
      destino: f.destino,
      salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
      llegada: horaVuelo(new Date(f.llegada), f.zona_destino, f.destino),
      duracionMinutos: f.duracion_minutos,
      imagenUrl: this.almacenamiento.urlImagenVuelo(f.imagen, f.destino),
      promocion: f.promocion,
      clases: {
        ECONOMICA: {
          costo: Number(f.costo_economica),
          precio: Number(f.precio_economica),
          cupos: f.cupos_economica,
        },
        PRIMERA: {
          costo: Number(f.costo_primera),
          precio: Number(f.precio_primera),
          cupos: f.cupos_primera,
        },
      },
    };
  }
}
