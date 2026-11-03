import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { NoticiasService } from '../noticias/noticias.service';
import {
  CAPACIDAD,
  ULTIMA_SILLA_PRIMERA,
  VENTANA_ENTRE_VUELOS_MINUTOS,
} from './constantes-vuelos';
import {
  aInstante,
  etiquetaZonaEn,
  horaVuelo,
  hoyEnZona,
} from './dominio/hora-vuelo';
import {
  calcularDuracionMinutos,
  calcularLlegada,
  motivoRutaParaTipo,
} from './dominio/ruta';
import { huboChoque, validarAnticipacion } from './dominio/salida';
import { CalcularVueloDto, CalculoVueloDto } from './dto/calcular-vuelo.dto';
import { ProgramarVueloDto } from './dto/programar-vuelo.dto';
import {
  MENSAJE_FECHA,
  MENSAJE_HORA,
  MENSAJE_ID_CIUDAD,
  MENSAJE_TIPO,
  esFechaIso,
  esHoraHHmm,
  esIdCiudad,
  esTipoVuelo,
} from './dto/validaciones-vuelo';
import { VueloProgramadoDto } from './dto/vuelo-programado.dto';
import { Ciudad } from './entities/ciudad.entity';

export const MENSAJE_HORA_INEXISTENTE =
  'Esa hora no existe en la ciudad de origen por el cambio de horario. Elige otra.';
export const MENSAJE_CIUDAD_INEXISTENTE = 'La ciudad elegida no existe.';
export const MENSAJE_OBLIGATORIO = 'Este campo es obligatorio.';
export const MENSAJE_COSTO =
  'El costo debe ser un número entero mayor que 0, sin centavos, de máximo $ 99.999.999.';
export const MENSAJE_PRIMERA_MENOR =
  'El costo de primera clase no puede ser menor que el de económica.';

const COSTO = /^[1-9]\d{0,7}$/;

/** Imagen que entrega multer (memoria). */
export interface ArchivoImagenVuelo {
  buffer: Buffer;
  size: number;
}

type Agregar = (campo: string, mensaje: string) => void;

interface FilaChoque {
  codigo_vuelo: number;
  salida: Date;
}

interface DatosVuelo {
  o: Ciudad;
  d: Ciudad;
  tipo: TipoVuelo;
  salida: Date;
  duracion: number;
  llegada: Date;
  economica: number;
  primera: number;
  clave: string | null;
}

/** Mensaje del choque (HU09-V4): código, ruta y salida del vuelo existente. */
function mensajeChoque(
  codigo: number,
  origen: string,
  destino: string,
  salida: { fecha: string; hora: string; zona: string },
): string {
  return `Ya existe el vuelo ${codigo} de ${origen} a ${destino} con salida el ${salida.fecha} a las ${salida.hora} (${salida.zona}). Entre dos vuelos de la misma ruta debe haber al menos ${VENTANA_ENTRE_VUELOS_MINUTOS} minutos.`;
}

/** Cálculo previo y programación de vuelos (CU-10, M2, M3, V1, V2). */
@Injectable()
export class ProgramacionService {
  private readonly logger = new Logger(ProgramacionService.name);

  constructor(
    @InjectRepository(Ciudad) private readonly ciudades: Repository<Ciudad>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
    private readonly noticias: NoticiasService,
  ) {}

  /**
   * Datos de la tarjeta «Datos calculados». No escribe ni valida anticipación
   * ni choque: eso se valida al programar.
   */
  async calcular(
    consulta: CalcularVueloDto,
    ahora: Date = new Date(),
  ): Promise<CalculoVueloDto> {
    const errores: ErrorCampo[] = [];
    const { origen, destino } = await this.cargarCiudades(
      consulta.idOrigen,
      consulta.idDestino ?? null,
      (campo, mensaje) => errores.push({ campo, mensaje }),
    );
    if (errores.length > 0 || !origen) {
      throw this.errorValidacion(errores);
    }
    const zonaOrigen = origen.zonaHoraria;
    const fechaZona = consulta.fecha ?? hoyEnZona(zonaOrigen, ahora);
    const referencia = aInstante(fechaZona, '12:00', zonaOrigen) ?? ahora;
    const resultado: CalculoVueloDto = {
      zonaOrigen: etiquetaZonaEn(referencia, zonaOrigen),
      tipo: consulta.tipo,
      duracionMinutos: null,
      salida: null,
      llegada: null,
    };
    if (!destino) {
      return resultado;
    }
    const motivo = motivoRutaParaTipo(consulta.tipo, origen, destino);
    if (motivo) {
      throw this.errorValidacion([motivo]);
    }
    resultado.duracionMinutos = calcularDuracionMinutos(origen, destino);
    if (consulta.fecha && consulta.hora) {
      const salida = aInstante(consulta.fecha, consulta.hora, zonaOrigen);
      if (!salida) {
        throw this.errorValidacion([
          { campo: 'hora', mensaje: MENSAJE_HORA_INEXISTENTE },
        ]);
      }
      resultado.salida = horaVuelo(salida, zonaOrigen, origen.nombre);
      resultado.llegada = horaVuelo(
        calcularLlegada(salida, resultado.duracionMinutos),
        destino.zonaHoraria,
        destino.nombre,
      );
    }
    return resultado;
  }

  /**
   * Programa un vuelo (CU-10): valida todo acumulando errores, sube la imagen,
   * y en una transacción con bloqueo de la ruta comprueba la ventana de 30
   * minutos y guarda vuelo, sillas y noticia. Después avisa por correo.
   */
  async programar(
    dto: ProgramarVueloDto,
    imagen?: ArchivoImagenVuelo,
    ahora: Date = new Date(),
  ): Promise<VueloProgramadoDto> {
    const errores: ErrorCampo[] = [];
    const agregar: Agregar = (campo, mensaje) =>
      errores.push({ campo, mensaje });

    const idOrigen = this.idValido(dto.idOrigen, 'idOrigen', agregar);
    const idDestino = this.idValido(dto.idDestino, 'idDestino', agregar);
    const { origen, destino } = await this.cargarCiudades(
      idOrigen,
      idDestino,
      agregar,
    );

    // Tipo elegido (V13) y ruta que corresponde a él.
    let tipo: TipoVuelo | null = null;
    if (dto.tipo === undefined || dto.tipo === '') {
      agregar('tipo', MENSAJE_OBLIGATORIO);
    } else if (!esTipoVuelo(dto.tipo)) {
      agregar('tipo', MENSAJE_TIPO);
    } else {
      tipo = dto.tipo as TipoVuelo;
    }
    let rutaValida = false;
    if (tipo && origen && destino) {
      const motivo = motivoRutaParaTipo(tipo, origen, destino);
      if (motivo) {
        agregar(motivo.campo, motivo.mensaje);
      } else {
        rutaValida = true;
      }
    }

    // Salida.
    let salida: Date | null = null;
    const fecha = this.texto(
      dto.fecha,
      'fecha',
      agregar,
      esFechaIso,
      MENSAJE_FECHA,
    );
    const hora = this.texto(
      dto.hora,
      'hora',
      agregar,
      esHoraHHmm,
      MENSAJE_HORA,
    );
    if (fecha && hora && origen) {
      salida = aInstante(fecha, hora, origen.zonaHoraria);
      if (!salida) {
        agregar('hora', MENSAJE_HORA_INEXISTENTE);
      }
    }
    if (salida && tipo) {
      const motivo = validarAnticipacion(salida, tipo, ahora);
      if (motivo) {
        // HU09-V3 marca fecha y hora con el mismo mensaje.
        agregar('fecha', motivo);
        agregar('hora', motivo);
      }
    }

    // Costos.
    const economica = this.costo(dto.costoEconomica, 'costoEconomica', agregar);
    const primera = this.costo(dto.costoPrimera, 'costoPrimera', agregar);
    if (economica !== null && primera !== null && primera < economica) {
      agregar('costoPrimera', MENSAJE_PRIMERA_MENOR);
    }

    // Imagen.
    if (imagen) {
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

    if (
      errores.length > 0 ||
      !origen ||
      !destino ||
      !tipo ||
      !rutaValida ||
      !salida ||
      economica === null ||
      primera === null
    ) {
      throw this.errorValidacion(errores);
    }

    const duracion = calcularDuracionMinutos(origen, destino);
    const llegada = calcularLlegada(salida, duracion);

    // Imagen fuera de la transacción: no retiene el bloqueo durante la red.
    let clave: string | null = null;
    let imagenOmitida = false;
    if (imagen) {
      try {
        clave = (await this.almacenamiento.guardarImagenVuelo(imagen)).clave;
      } catch {
        // Sin datos personales ni del archivo en el log.
        this.logger.error('No se pudo guardar la imagen del vuelo.');
        imagenOmitida = true;
      }
    }

    let codigo: number;
    try {
      codigo = await this.dataSource.transaction((manager) =>
        this.guardar(manager, {
          o: origen,
          d: destino,
          tipo,
          salida,
          duracion,
          llegada,
          economica,
          primera,
          clave,
        }),
      );
    } catch (error) {
      if (clave) {
        await this.almacenamiento.borrarImagenVuelo(clave).catch(() => {
          this.logger.error(
            'No se pudo borrar la imagen de un vuelo no creado.',
          );
        });
      }
      throw error;
    }

    const horaSalida = horaVuelo(salida, origen.zonaHoraria, origen.nombre);
    try {
      await this.noticias.notificarVueloNuevo({
        codigoVuelo: codigo,
        origen: origen.nombre,
        destino: destino.nombre,
        salida: horaSalida,
        costoEconomica: String(economica),
      });
    } catch {
      this.logger.error(`No se pudo avisar por correo del vuelo ${codigo}.`);
    }

    return {
      codigo,
      tipo,
      origen: origen.nombre,
      destino: destino.nombre,
      duracionMinutos: duracion,
      salida: horaSalida,
      llegada: horaVuelo(llegada, destino.zonaHoraria, destino.nombre),
      costoEconomica: economica,
      costoPrimera: primera,
      imagenUrl: this.almacenamiento.urlImagenVuelo(clave),
      imagenOmitida,
    };
  }

  /** Bloquea la ruta, comprueba la ventana y escribe vuelo, sillas y noticia. */
  private async guardar(
    manager: EntityManager,
    v: DatosVuelo,
  ): Promise<number> {
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `${v.o.id}:${v.d.id}`,
    ]);
    const cercanos: FilaChoque[] = await manager.query(
      `SELECT codigo_vuelo, salida FROM vuelo
       WHERE id_ciudad_origen = $1 AND id_ciudad_destino = $2
         AND estado <> 'CANCELADO'
         AND salida BETWEEN $3::timestamptz - make_interval(mins => $4::int)
                        AND $3::timestamptz + make_interval(mins => $4::int)
       ORDER BY salida`,
      [v.o.id, v.d.id, v.salida, VENTANA_ENTRE_VUELOS_MINUTOS],
    );
    const choque = cercanos.find((f) =>
      huboChoque(new Date(f.salida), v.salida),
    );
    if (choque) {
      const mensaje = mensajeChoque(
        choque.codigo_vuelo,
        v.o.nombre,
        v.d.nombre,
        horaVuelo(new Date(choque.salida), v.o.zonaHoraria, v.o.nombre),
      );
      throw new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, mensaje, [
        { campo: 'hora', mensaje },
      ]);
    }
    const filas: { codigo_vuelo: number }[] = await manager.query(
      `INSERT INTO vuelo (id_ciudad_origen, id_ciudad_destino, tipo, salida, duracion_minutos,
                          llegada, costo_economica, costo_primera, imagen)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING codigo_vuelo`,
      [
        v.o.id,
        v.d.id,
        v.tipo,
        v.salida,
        v.duracion,
        v.llegada,
        v.economica,
        v.primera,
        v.clave,
      ],
    );
    const codigo = filas[0].codigo_vuelo;
    await manager.query(
      `INSERT INTO silla (codigo_vuelo, numero, clase)
       SELECT $1, n, CASE WHEN n <= $2 THEN 'PRIMERA' ELSE 'ECONOMICA' END
       FROM generate_series(1, $3::int) n`,
      [codigo, ULTIMA_SILLA_PRIMERA[v.tipo], CAPACIDAD[v.tipo]],
    );
    await this.noticias.publicarVuelo(manager, {
      codigoVuelo: codigo,
      origen: v.o.nombre,
      destino: v.d.nombre,
      salida: horaVuelo(v.salida, v.o.zonaHoraria, v.o.nombre),
      costoEconomica: String(v.economica),
    });
    return codigo;
  }

  private idValido(
    valor: string | undefined,
    campo: string,
    agregar: Agregar,
  ): string | null {
    if (valor === undefined || valor === '') {
      agregar(campo, MENSAJE_OBLIGATORIO);
      return null;
    }
    if (!esIdCiudad(valor)) {
      agregar(campo, MENSAJE_ID_CIUDAD);
      return null;
    }
    return valor;
  }

  private texto(
    valor: string | undefined,
    campo: string,
    agregar: Agregar,
    valido: (v: unknown) => boolean,
    mensaje: string,
  ): string | null {
    if (valor === undefined || valor === '') {
      agregar(campo, MENSAJE_OBLIGATORIO);
      return null;
    }
    if (!valido(valor)) {
      agregar(campo, mensaje);
      return null;
    }
    return valor;
  }

  private costo(
    valor: string | undefined,
    campo: string,
    agregar: Agregar,
  ): number | null {
    if (valor === undefined || valor === '') {
      agregar(campo, MENSAJE_OBLIGATORIO);
      return null;
    }
    if (typeof valor !== 'string' || !COSTO.test(valor)) {
      agregar(campo, MENSAJE_COSTO);
      return null;
    }
    return Number(valor);
  }

  /** Carga origen y destino; una ciudad que no existe es un error de su campo. */
  private async cargarCiudades(
    idOrigen: string | null,
    idDestino: string | null,
    agregar: Agregar,
  ): Promise<{ origen: Ciudad | null; destino: Ciudad | null }> {
    const ids = [idOrigen, idDestino].filter((i): i is string => i !== null);
    const filas =
      ids.length > 0
        ? await this.ciudades.find({ where: { id: In(ids) } })
        : [];
    const origen = idOrigen
      ? (filas.find((c) => c.id === idOrigen) ?? null)
      : null;
    const destino = idDestino
      ? (filas.find((c) => c.id === idDestino) ?? null)
      : null;
    if (idOrigen && !origen) {
      agregar('idOrigen', MENSAJE_CIUDAD_INEXISTENTE);
    }
    if (idDestino && !destino) {
      agregar('idDestino', MENSAJE_CIUDAD_INEXISTENTE);
    }
    return { origen, destino };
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
