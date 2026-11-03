import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DateTime } from 'luxon';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { NoticiasService } from '../noticias/noticias.service';
import {
  DisponibilidadService,
  MENSAJE_VUELO_NO_ENCONTRADO,
} from './disponibilidad.service';
import { bloquearRuta, verificarChoque } from './dominio/choque';
import {
  CambiosEdicion,
  PedidoEdicion,
  cambiosDeEdicion,
  modoEdicion,
} from './dominio/edicion';
import { estadoEfectivo } from './dominio/estado-efectivo';
import { aInstante, horaVuelo } from './dominio/hora-vuelo';
import { calcularLlegada } from './dominio/ruta';
import { validarAnticipacion } from './dominio/salida';
import { EditarVueloDto } from './dto/editar-vuelo.dto';
import {
  MENSAJE_FECHA,
  MENSAJE_HORA,
  MENSAJE_PUERTA,
  MENSAJE_VERSION,
  esCostoVuelo,
  esFechaIso,
  esHoraHHmm,
  esPuerta,
  esVersion,
  normalizarPuerta,
} from './dto/validaciones-vuelo';
import { VueloEdicionDto } from './dto/vuelo-edicion.dto';
import { DatosEdicionDto, VueloEditadoDto } from './dto/vuelo-editado.dto';
import {
  MENSAJE_COSTO,
  MENSAJE_HORA_INEXISTENTE,
  MENSAJE_OBLIGATORIO,
  MENSAJE_PRIMERA_MENOR,
  ArchivoImagenVuelo,
} from './programacion.service';

export const MENSAJE_VUELO_MODIFICADO = 'El vuelo cambió, recarga.';
export const MENSAJE_VUELO_NO_EDITABLE = 'Este vuelo ya no se puede editar.';
export const MENSAJE_VUELO_CON_VENTAS =
  'Este vuelo tiene ventas o reservas vigentes: solo puedes cambiar la puerta de embarque.';
export const MENSAJE_IMAGEN_Y_QUITAR =
  'Elige una imagen nueva o quita la actual, no las dos cosas.';
export const MENSAJE_QUITAR_IMAGEN =
  'El valor de «quitar imagen» no es válido.';

/** Vuelo con sus ciudades, tal como lo necesita la edición. */
interface VueloCompleto {
  codigo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  duracion: number;
  economica: number;
  primera: number;
  imagen: string | null;
  puerta: string | null;
  version: number;
  origen: { id: string; nombre: string; zonaHoraria: string };
  destino: { id: string; nombre: string; zonaHoraria: string };
}

interface FilaVueloCompleto {
  codigo_vuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  duracion_minutos: number;
  costo_economica: string;
  costo_primera: string;
  imagen: string | null;
  puerta_embarque: string | null;
  version: number;
  id_origen: string;
  origen: string;
  zona_origen: string;
  id_destino: string;
  destino: string;
  zona_destino: string;
}

interface Interpretado {
  version: number;
  pedido: PedidoEdicion;
}

interface ResultadoTransaccion {
  antes: DatosEdicionDto;
  ahora: DatosEdicionDto;
  version: number;
  imagenAnterior: string | null;
  reemplazada: boolean;
}

/** Edición de un vuelo y de su puerta de embarque (CU-11, V2, V4, V5, V6, V7). */
@Injectable()
export class EdicionVueloService {
  private readonly logger = new Logger(EdicionVueloService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly almacenamiento: AlmacenamientoService,
    private readonly noticias: NoticiasService,
  ) {}

  /** Datos de la pantalla de edición. @throws ErrorApi 404. */
  async obtener(
    codigo: number,
    ahora: Date = new Date(),
  ): Promise<VueloEdicionDto> {
    const v = await this.cargar(this.dataSource.manager, codigo);
    const estado = estadoEfectivo(v, ahora);
    const conVentas =
      estado === EstadoVuelo.PROGRAMADO
        ? await this.disponibilidad.tieneVentas(codigo)
        : false;
    const local = DateTime.fromJSDate(v.salida, { zone: v.origen.zonaHoraria });
    const llegada = calcularLlegada(v.salida, v.duracion);
    return {
      codigo: v.codigo,
      estado,
      tipo: v.tipo,
      idOrigen: v.origen.id,
      origen: v.origen.nombre,
      idDestino: v.destino.id,
      destino: v.destino.nombre,
      fecha: local.toFormat('yyyy-MM-dd'),
      hora: local.toFormat('HH:mm'),
      salida: horaVuelo(v.salida, v.origen.zonaHoraria, v.origen.nombre),
      llegada: horaVuelo(llegada, v.destino.zonaHoraria, v.destino.nombre),
      duracionMinutos: v.duracion,
      costoEconomica: v.economica,
      costoPrimera: v.primera,
      puerta: v.puerta,
      imagenUrl: this.almacenamiento.urlImagenVuelo(v.imagen),
      tieneImagen: v.imagen !== null,
      version: v.version,
      modo: modoEdicion(estado, conVentas),
    };
  }

  /**
   * Edita datos y/o puerta (plan §6). Valida campos, comprueba el estado con una
   * lectura previa, sube la imagen fuera de la transacción y escribe con el
   * vuelo bloqueado, revalidando versión, estado y ventas.
   */
  async editar(
    codigo: number,
    dto: EditarVueloDto,
    imagen?: ArchivoImagenVuelo,
    ahora: Date = new Date(),
  ): Promise<VueloEditadoDto> {
    const actual = await this.cargar(this.dataSource.manager, codigo);
    const { version, pedido } = this.interpretar(dto, imagen, actual, ahora);

    // Lectura previa sin bloqueo: falla rápido antes de subir la imagen.
    const previos = cambiosDeEdicion(this.editable(actual), pedido);
    await this.comprobar(actual, version, previos, pedido, ahora, () =>
      this.disponibilidad.tieneVentas(codigo),
    );
    if (!previos.alguno) {
      return this.respuesta(actual, actual, actual.version, false);
    }

    let clave: string | null = null;
    let imagenOmitida = false;
    if (imagen) {
      try {
        clave = (await this.almacenamiento.guardarImagenVuelo(imagen)).clave;
      } catch {
        // Sin datos del archivo en el log.
        this.logger.error('No se pudo guardar la imagen del vuelo.');
        imagenOmitida = true;
      }
    }
    const final: PedidoEdicion = { ...pedido, imagenNueva: clave !== null };
    if (
      imagenOmitida &&
      !cambiosDeEdicion(this.editable(actual), final).alguno
    ) {
      return this.respuesta(actual, actual, actual.version, true);
    }

    let resultado: ResultadoTransaccion;
    try {
      resultado = await this.dataSource.transaction((manager) =>
        this.escribir(manager, codigo, version, final, clave, ahora),
      );
    } catch (error) {
      if (clave) {
        await this.almacenamiento.borrarImagenVuelo(clave).catch(() => {
          this.logger.error(
            'No se pudo borrar la imagen nueva de una edición fallida.',
          );
        });
      }
      throw error;
    }

    if (resultado.reemplazada && resultado.imagenAnterior) {
      await this.almacenamiento
        .borrarImagenVuelo(resultado.imagenAnterior)
        .catch(() => {
          this.logger.error('No se pudo borrar la imagen anterior del vuelo.');
        });
    }
    return {
      codigo,
      origen: actual.origen.nombre,
      destino: actual.destino.nombre,
      version: resultado.version,
      duracionMinutos: actual.duracion,
      antes: resultado.antes,
      ahora: resultado.ahora,
      imagenOmitida,
    };
  }

  /** Transacción: bloquea el vuelo, revalida y escribe. */
  private async escribir(
    manager: EntityManager,
    codigo: number,
    version: number,
    pedido: PedidoEdicion,
    clave: string | null,
    ahora: Date,
  ): Promise<ResultadoTransaccion> {
    await this.disponibilidad.bloquearVuelo(manager, codigo);
    const v = await this.cargar(manager, codigo);
    const cambios = cambiosDeEdicion(this.editable(v), pedido);
    await this.comprobar(v, version, cambios, pedido, ahora, () =>
      this.disponibilidad.tieneVentas(codigo, manager),
    );
    const antes = this.datos(v, v);
    if (!cambios.alguno) {
      return {
        antes,
        ahora: antes,
        version: v.version,
        imagenAnterior: null,
        reemplazada: false,
      };
    }

    const nueva: VueloCompleto = {
      ...v,
      salida: cambios.salida && pedido.salida ? pedido.salida : v.salida,
      economica: pedido.costoEconomica ?? v.economica,
      primera: pedido.costoPrimera ?? v.primera,
      puerta: pedido.puerta !== undefined ? pedido.puerta : v.puerta,
      imagen: cambios.imagen ? clave : v.imagen,
    };
    if (cambios.salida) {
      await bloquearRuta(manager, v.origen.id, v.destino.id);
      await verificarChoque(manager, {
        origen: v.origen,
        destino: v.destino,
        salida: nueva.salida,
        excluirCodigo: codigo,
      });
    }

    // Solo las columnas que cambian; llegada y duración van juntas (CHECK).
    const sets: string[] = [];
    const valores: unknown[] = [];
    const poner = (columna: string, valor: unknown) => {
      valores.push(valor);
      sets.push(`${columna} = $${valores.length}`);
    };
    if (cambios.salida) {
      poner('salida', nueva.salida);
      poner('duracion_minutos', v.duracion);
      poner('llegada', calcularLlegada(nueva.salida, v.duracion));
    }
    if (cambios.costoEconomica) {
      poner('costo_economica', nueva.economica);
    }
    if (cambios.costoPrimera) {
      poner('costo_primera', nueva.primera);
    }
    if (cambios.imagen) {
      poner('imagen', nueva.imagen);
    }
    if (cambios.puerta) {
      poner('puerta_embarque', nueva.puerta);
    }
    valores.push(codigo);
    await manager.query(
      `UPDATE vuelo SET ${sets.join(', ')}, version = version + 1
       WHERE codigo_vuelo = $${valores.length}`,
      valores,
    );

    if (cambios.salida || cambios.costoEconomica) {
      await this.noticias.actualizarVuelo(manager, {
        codigoVuelo: codigo,
        origen: v.origen.nombre,
        destino: v.destino.nombre,
        salida: horaVuelo(nueva.salida, v.origen.zonaHoraria, v.origen.nombre),
        costoEconomica: String(nueva.economica),
      });
    }
    return {
      antes,
      ahora: this.datos(nueva, v),
      version: v.version + 1,
      imagenAnterior: v.imagen,
      reemplazada: cambios.imagen,
    };
  }

  /**
   * Orden de las comprobaciones: versión, estado efectivo, ventas (si cambian
   * datos) y anticipación (si cambia la salida). El choque va en la transacción.
   */
  private async comprobar(
    v: VueloCompleto,
    version: number,
    cambios: CambiosEdicion,
    pedido: PedidoEdicion,
    ahora: Date,
    hayVentas: () => Promise<boolean>,
  ): Promise<void> {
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
    if (cambios.datos && (await hayVentas())) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.VUELO_CON_VENTAS,
        MENSAJE_VUELO_CON_VENTAS,
      );
    }
    if (cambios.salida && pedido.salida) {
      const motivo = validarAnticipacion(pedido.salida, v.tipo, ahora);
      if (motivo) {
        // Mismo mensaje en fecha y hora, como al programar (HU09-V3).
        throw this.errorValidacion([
          { campo: 'fecha', mensaje: motivo },
          { campo: 'hora', mensaje: motivo },
        ]);
      }
    }
  }

  /** Valida formatos y reglas de campo acumulando errores (HU10-V6). */
  private interpretar(
    dto: EditarVueloDto,
    imagen: ArchivoImagenVuelo | undefined,
    actual: VueloCompleto,
    ahora: Date,
  ): Interpretado {
    const errores: ErrorCampo[] = [];
    const agregar = (campo: string, mensaje: string) =>
      errores.push({ campo, mensaje });
    const vacio = (valor: unknown) => valor === undefined || valor === '';

    let version = 0;
    if (vacio(dto.version)) {
      agregar('version', MENSAJE_OBLIGATORIO);
    } else if (!esVersion(dto.version)) {
      agregar('version', MENSAJE_VERSION);
    } else {
      version = Number(dto.version);
    }

    // Fecha y hora van juntas.
    let salida: Date | undefined;
    if (vacio(dto.fecha) !== vacio(dto.hora)) {
      agregar(vacio(dto.fecha) ? 'fecha' : 'hora', MENSAJE_OBLIGATORIO);
    }
    let fechaOk = !vacio(dto.fecha);
    let horaOk = !vacio(dto.hora);
    if (fechaOk && !esFechaIso(dto.fecha)) {
      agregar('fecha', MENSAJE_FECHA);
      fechaOk = false;
    }
    if (horaOk && !esHoraHHmm(dto.hora)) {
      agregar('hora', MENSAJE_HORA);
      horaOk = false;
    }
    if (fechaOk && horaOk) {
      const instante = aInstante(
        dto.fecha as string,
        dto.hora as string,
        actual.origen.zonaHoraria,
      );
      if (instante) {
        salida = instante;
      } else {
        agregar('hora', MENSAJE_HORA_INEXISTENTE);
      }
    }

    // Costos: la comparación usa el valor final de los dos.
    const costo = (campo: 'costoEconomica' | 'costoPrimera') => {
      const valor = dto[campo];
      if (valor === undefined) {
        return undefined;
      }
      if (valor === '') {
        agregar(campo, MENSAJE_OBLIGATORIO);
        return null;
      }
      if (!esCostoVuelo(valor)) {
        agregar(campo, MENSAJE_COSTO);
        return null;
      }
      return Number(valor);
    };
    const economica = costo('costoEconomica');
    const primera = costo('costoPrimera');
    const finalEconomica =
      economica === undefined ? actual.economica : economica;
    const finalPrimera = primera === undefined ? actual.primera : primera;
    if (
      (economica !== undefined || primera !== undefined) &&
      finalEconomica !== null &&
      finalPrimera !== null &&
      finalPrimera < finalEconomica
    ) {
      agregar('costoPrimera', MENSAJE_PRIMERA_MENOR);
    }

    // Puerta: recortada y en mayúsculas; vacía = sin puerta (Clarificación 4).
    let puerta: string | null | undefined;
    if (dto.puerta !== undefined) {
      if (typeof dto.puerta !== 'string') {
        agregar('puerta', MENSAJE_PUERTA);
      } else {
        const normal = normalizarPuerta(dto.puerta);
        if (normal !== null && !esPuerta(normal)) {
          agregar('puerta', MENSAJE_PUERTA);
        } else {
          puerta = normal;
        }
      }
    }

    // Imagen.
    let quitarImagen = false;
    if (dto.quitarImagen === 'true') {
      quitarImagen = true;
    } else if (dto.quitarImagen !== undefined && dto.quitarImagen !== 'false') {
      agregar('quitarImagen', MENSAJE_QUITAR_IMAGEN);
    }
    if (imagen) {
      if (quitarImagen) {
        agregar('imagen', MENSAJE_IMAGEN_Y_QUITAR);
      } else {
        try {
          this.almacenamiento.validarImagenSubida(imagen);
        } catch (error) {
          agregar(
            'imagen',
            error instanceof ErrorApi
              ? error.message
              : 'No se pudo validar la imagen.',
          );
        }
      }
    }

    if (errores.length > 0) {
      // HU10-V6: la anticipación se muestra junto con los demás errores de
      // campo. Sin otros errores se evalúa después de las comprobaciones de
      // estado (versión, estado, ventas), en `comprobar`.
      if (salida && salida.getTime() !== actual.salida.getTime()) {
        const motivo = validarAnticipacion(salida, actual.tipo, ahora);
        if (motivo) {
          agregar('fecha', motivo);
          agregar('hora', motivo);
        }
      }
      throw this.errorValidacion(errores);
    }
    return {
      version,
      pedido: {
        salida,
        costoEconomica: economica ?? undefined,
        costoPrimera: primera ?? undefined,
        puerta,
        imagenNueva: imagen !== undefined,
        quitarImagen,
      },
    };
  }

  private editable(v: VueloCompleto) {
    return {
      salida: v.salida,
      costoEconomica: v.economica,
      costoPrimera: v.primera,
      puerta: v.puerta,
      imagen: v.imagen,
    };
  }

  /** Datos para «antes / ahora», con las zonas del vuelo guardado. */
  private datos(v: VueloCompleto, base: VueloCompleto): DatosEdicionDto {
    return {
      salida: horaVuelo(v.salida, base.origen.zonaHoraria, base.origen.nombre),
      llegada: horaVuelo(
        calcularLlegada(v.salida, base.duracion),
        base.destino.zonaHoraria,
        base.destino.nombre,
      ),
      costoEconomica: v.economica,
      costoPrimera: v.primera,
      puerta: v.puerta,
      imagenUrl: this.almacenamiento.urlImagenVuelo(v.imagen),
    };
  }

  private respuesta(
    antes: VueloCompleto,
    ahora: VueloCompleto,
    version: number,
    imagenOmitida: boolean,
  ): VueloEditadoDto {
    return {
      codigo: antes.codigo,
      origen: antes.origen.nombre,
      destino: antes.destino.nombre,
      version,
      duracionMinutos: antes.duracion,
      antes: this.datos(antes, antes),
      ahora: this.datos(ahora, antes),
      imagenOmitida,
    };
  }

  private async cargar(
    manager: EntityManager,
    codigo: number,
  ): Promise<VueloCompleto> {
    const filas: FilaVueloCompleto[] = await manager.query(
      `SELECT v.codigo_vuelo, v.tipo, v.estado, v.salida, v.duracion_minutos,
              v.costo_economica, v.costo_primera, v.imagen, v.puerta_embarque, v.version,
              o.id_ciudad AS id_origen, o.nombre AS origen, o.zona_horaria AS zona_origen,
              d.id_ciudad AS id_destino, d.nombre AS destino, d.zona_horaria AS zona_destino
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
    const f = filas[0];
    return {
      codigo: f.codigo_vuelo,
      tipo: f.tipo,
      estado: f.estado,
      salida: new Date(f.salida),
      duracion: f.duracion_minutos,
      economica: Number(f.costo_economica),
      primera: Number(f.costo_primera),
      imagen: f.imagen,
      puerta: f.puerta_embarque,
      version: f.version,
      origen: {
        id: f.id_origen,
        nombre: f.origen,
        zonaHoraria: f.zona_origen,
      },
      destino: {
        id: f.id_destino,
        nombre: f.destino,
        zonaHoraria: f.zona_destino,
      },
    };
  }

  private errorValidacion(errores: ErrorCampo[]): ErrorApi {
    return new ErrorApi(
      400,
      CODIGOS_ERROR.VALIDACION,
      MENSAJE_VALIDACION,
      errores,
    );
  }
}
