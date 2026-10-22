import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, QueryFailedError } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { generarHash } from '../common/seguridad/contrasenas';
import {
  generarContrasenaTemporal,
  generarUsuarioProvisional,
} from '../common/seguridad/credenciales-temporales';
import { CorreoService } from '../correo/correo.service';
import {
  plantillaBienvenidaAdministrador,
  plantillaReenvioClave,
} from '../correo/plantillas/administrador';
import { AdministradorDto } from './dto/administrador.dto';
import { ListarAdministradoresDto } from './dto/listar-administradores.dto';
import { PaginaAdministradoresDto } from './dto/pagina-administradores.dto';

/** Tamaño fijo de página. */
export const TAMANO_PAGINA = 10;

/** Intentos de elegir otro usuario provisional si choca con uno existente. */
const MAXIMO_INTENTOS_USUARIO = 3;

export const MENSAJE_CORREO_REPETIDO = 'Ese correo ya está registrado.';
export const MENSAJE_NO_ENCONTRADO = 'No se encontró el administrador.';
export const MENSAJE_NO_SE_DESACTIVA =
  'Solo se puede desactivar a un administrador activo o bloqueado.';
export const MENSAJE_NO_SE_REACTIVA =
  'Solo se puede reactivar a un administrador desactivado.';
export const MENSAJE_YA_COMPLETO =
  'Este administrador ya completó su registro.';

/** Fila de `usuario` con lo necesario para armar un `AdministradorDto`. */
export interface FilaAdministrador {
  id_usuario: string;
  correo: string;
  usuario: string;
  nombres: string | null;
  apellidos: string | null;
  estado: EstadoUsuario;
  fecha_creacion: Date;
}

export const COLUMNAS_ADMINISTRADOR =
  'id_usuario, correo, usuario, nombres, apellidos, estado, fecha_creacion';

const EXISTE_CORREO = `SELECT 1 FROM usuario WHERE lower(correo) = $1 LIMIT 1`;

const CREAR_ADMINISTRADOR = `
  INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado)
  VALUES ('ADMINISTRADOR', $1, $2, $3, 'PENDIENTE_REGISTRO')
  RETURNING ${COLUMNAS_ADMINISTRADOR}`;

/** Un UPDATE condicionado al estado: una carrera nunca deja un estado inválido (§4.4). */
const CAMBIAR_CLAVE_PENDIENTE = `
  UPDATE usuario
     SET contrasena_hash = $2
   WHERE id_usuario = $1
     AND tipo = 'ADMINISTRADOR'
     AND eliminado = false
     AND estado = 'PENDIENTE_REGISTRO'
RETURNING correo`;

const ESTADO_DE_ADMINISTRADOR = `
  SELECT estado
    FROM usuario
   WHERE id_usuario = $1 AND tipo = 'ADMINISTRADOR' AND eliminado = false`;

const FILTRO_ADMINISTRADORES = `tipo = 'ADMINISTRADOR' AND eliminado = false`;

/** Una sola sentencia condicionada al estado (§4.4): una carrera no deja un estado inválido. */
const DESACTIVAR = `
  UPDATE usuario
     SET estado = 'DESACTIVADO'
   WHERE id_usuario = $1 AND ${FILTRO_ADMINISTRADORES}
     AND estado IN ('ACTIVO', 'BLOQUEADO')
RETURNING ${COLUMNAS_ADMINISTRADOR}`;

const REACTIVAR = `
  UPDATE usuario
     SET estado = 'ACTIVO', intentos_fallidos = 0
   WHERE id_usuario = $1 AND ${FILTRO_ADMINISTRADORES}
     AND estado = 'DESACTIVADO'
RETURNING ${COLUMNAS_ADMINISTRADOR}`;

/** Borrado físico: solo un pendiente. El correo queda libre. */
const BORRAR_PENDIENTE = `
  DELETE FROM usuario
   WHERE id_usuario = $1 AND ${FILTRO_ADMINISTRADORES}
     AND estado = 'PENDIENTE_REGISTRO'
RETURNING id_usuario`;

/** Borrado lógico: correo, usuario y documento siguen ocupados. */
const ELIMINAR_LOGICO = `
  UPDATE usuario
     SET eliminado = true, estado = 'DESACTIVADO'
   WHERE id_usuario = $1 AND ${FILTRO_ADMINISTRADORES}
     AND estado <> 'PENDIENTE_REGISTRO'
RETURNING id_usuario`;

/** Casos de uso CU-06 a CU-08. La autorización (solo root) la aplica el controlador. */
@Injectable()
export class AdministradoresService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  /** HU-6. El correo ya llega recortado y en minúsculas (DTO). */
  async crear(correo: string): Promise<AdministradorDto> {
    const existentes = await this.dataSource.query<unknown[]>(EXISTE_CORREO, [
      correo,
    ]);
    if (existentes.length > 0) {
      throw this.correoRepetido();
    }

    const temporal = generarContrasenaTemporal();
    const hash = await generarHash(temporal);
    const fila = await this.insertar(correo, hash);

    // En segundo plano: si el correo falla, root usa «Reenviar clave».
    const plantilla = plantillaBienvenidaAdministrador(
      this.urlIngreso(),
      fila.correo,
      temporal,
    );
    this.correo.enviar({
      para: fila.correo,
      asunto: plantilla.asunto,
      html: plantilla.html,
    });
    return this.aDto(fila);
  }

  /** HU-6, flujo alternativo. Solo cuentas pendientes; la clave anterior deja de servir. */
  async reenviarClave(id: string): Promise<{ mensaje: string }> {
    const temporal = generarContrasenaTemporal();
    const hash = await generarHash(temporal);
    const resultado = await this.dataSource.query<
      [{ correo: string }[], number]
    >(CAMBIAR_CLAVE_PENDIENTE, [id, hash]);
    const actualizadas = resultado[0];
    if (actualizadas.length === 0) {
      await this.distinguirNoActualizada(id, MENSAJE_YA_COMPLETO);
    }
    const correo = actualizadas[0].correo;

    const plantilla = plantillaReenvioClave(
      this.urlIngreso(),
      correo,
      temporal,
    );
    this.correo.enviar({
      para: correo,
      asunto: plantilla.asunto,
      html: plantilla.html,
    });
    return { mensaje: `Enviamos una nueva clave inicial a ${correo}.` };
  }

  /** HU-8.1. Más recientes primero; sin eliminados ni root. */
  async listar(
    consulta: ListarAdministradoresDto,
  ): Promise<PaginaAdministradoresDto> {
    const pagina = consulta.pagina ?? 1;
    const parametros: unknown[] = [];
    let filtro = FILTRO_ADMINISTRADORES;
    if (consulta.estado) {
      parametros.push(consulta.estado);
      filtro += ` AND estado = $${parametros.length}`;
    }
    const [{ total }] = await this.dataSource.query<{ total: number }[]>(
      `SELECT count(*)::int AS total FROM usuario WHERE ${filtro}`,
      parametros,
    );
    const filas = await this.dataSource.query<FilaAdministrador[]>(
      `SELECT ${COLUMNAS_ADMINISTRADOR}
         FROM usuario
        WHERE ${filtro}
        ORDER BY fecha_creacion DESC, id_usuario
        LIMIT ${TAMANO_PAGINA} OFFSET $${parametros.length + 1}`,
      [...parametros, (pagina - 1) * TAMANO_PAGINA],
    );
    return {
      elementos: filas.map((fila) => this.aDto(fila)),
      total,
      pagina,
      tamano: TAMANO_PAGINA,
    };
  }

  /** HU-8.2. */
  desactivar(id: string): Promise<AdministradorDto> {
    return this.cambiarEstado(DESACTIVAR, id, MENSAJE_NO_SE_DESACTIVA);
  }

  /** HU-8.3. Deja los intentos en 0, también si estaba bloqueado antes de desactivarlo. */
  reactivar(id: string): Promise<AdministradorDto> {
    return this.cambiarEstado(REACTIVAR, id, MENSAJE_NO_SE_REACTIVA);
  }

  /** HU-8.4 y HU-8.5: físico si está pendiente; lógico en cualquier otro estado. */
  async eliminar(id: string): Promise<void> {
    const [borradas] = await this.dataSource.query<[unknown[], number]>(
      BORRAR_PENDIENTE,
      [id],
    );
    if (borradas.length > 0) {
      return;
    }
    const [actualizadas] = await this.dataSource.query<[unknown[], number]>(
      ELIMINAR_LOGICO,
      [id],
    );
    if (actualizadas.length === 0) {
      throw this.noEncontrado();
    }
  }

  private async cambiarEstado(
    sentencia: string,
    id: string,
    mensajeConflicto: string,
  ): Promise<AdministradorDto> {
    const [filas] = await this.dataSource.query<[FilaAdministrador[], number]>(
      sentencia,
      [id],
    );
    if (filas.length === 0) {
      await this.distinguirNoActualizada(id, mensajeConflicto);
    }
    return this.aDto(filas[0]);
  }

  /** `INSERT` con reintento si el usuario provisional choca (azar improbable, pero posible). */
  private async insertar(
    correo: string,
    hash: string,
  ): Promise<FilaAdministrador> {
    for (let intento = 1; ; intento++) {
      try {
        const filas = await this.dataSource.query<FilaAdministrador[]>(
          CREAR_ADMINISTRADOR,
          [generarUsuarioProvisional(), correo, hash],
        );
        return filas[0];
      } catch (error) {
        const indice = this.indiceUnico(error);
        if (indice === 'uq_usuario_correo') {
          // Carrera: otra petición creó el mismo correo entre la consulta y el INSERT.
          throw this.correoRepetido();
        }
        if (
          indice === 'uq_usuario_usuario' &&
          intento < MAXIMO_INTENTOS_USUARIO
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  /** Sin filas actualizadas: 404 si no es un administrador vivo; 409 si ya no está pendiente. */
  private async distinguirNoActualizada(
    id: string,
    mensajeConflicto: string,
  ): Promise<never> {
    const filas = await this.dataSource.query<{ estado: EstadoUsuario }[]>(
      ESTADO_DE_ADMINISTRADOR,
      [id],
    );
    if (filas.length === 0) {
      throw this.noEncontrado();
    }
    throw new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, mensajeConflicto);
  }

  aDto(fila: FilaAdministrador): AdministradorDto {
    const pendiente = fila.estado === EstadoUsuario.PENDIENTE_REGISTRO;
    const nombre = [fila.nombres, fila.apellidos].filter(Boolean).join(' ');
    return {
      id: fila.id_usuario,
      correo: fila.correo,
      usuario: pendiente ? null : fila.usuario,
      nombreCompleto: pendiente || !nombre ? null : nombre,
      estado: fila.estado,
      fechaCreacion: new Date(fila.fecha_creacion).toISOString(),
    };
  }

  private urlIngreso(): string {
    const base = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');
    return `${base}/iniciar-sesion`;
  }

  private indiceUnico(error: unknown): string | null {
    if (!(error instanceof QueryFailedError)) {
      return null;
    }
    const origen = error.driverError as
      { code?: string; constraint?: string } | undefined;
    return origen?.code === '23505' ? (origen.constraint ?? null) : null;
  }

  private correoRepetido(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.DATO_REPETIDO,
      'Algunos datos ya están registrados.',
      [{ campo: 'correo', mensaje: MENSAJE_CORREO_REPETIDO }],
    );
  }

  noEncontrado(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_NO_ENCONTRADO,
    );
  }
}
