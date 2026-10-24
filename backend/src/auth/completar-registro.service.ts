import { Injectable, Logger } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { Genero } from '../common/enums/genero.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { generarHash, verificar } from '../common/seguridad/contrasenas';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { UbicacionesService } from '../ubicaciones/ubicaciones.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { CompletarRegistroDto } from './dto/completar-registro.dto';
import { CompletarRegistroRespuestaDto } from './dto/sesion.dto';
import type { ArchivoImagen } from './registro.service';

type CampoRepetido = 'dni' | 'usuario';

const MENSAJES_REPETIDO: Record<CampoRepetido, string> = {
  dni: 'Ya existe un administrador registrado con ese documento.',
  usuario: 'Ese usuario ya está en uso.',
};

/** Índices únicos de la base, para traducir el error 23505 de una carrera. */
const CAMPO_POR_INDICE: Record<string, CampoRepetido> = {
  uq_usuario_documento: 'dni',
  uq_usuario_usuario: 'usuario',
};

export const MENSAJE_YA_ACTIVA = 'Tu cuenta ya completó el registro.';
export const MENSAJE_IGUAL_A_TEMPORAL =
  'La contraseña nueva debe ser distinta de la temporal.';

const LEER_CUENTA = `
  SELECT estado, contrasena_hash
    FROM usuario
   WHERE id_usuario = $1 AND tipo = 'ADMINISTRADOR' AND eliminado = false`;

/** `$2` usuario, `$3` tipo de documento, `$4` número; `$1` es la propia cuenta. */
const CONSULTA_REPETIDOS = `
  SELECT COALESCE(bool_or(lower(usuario) = $2), false) AS usuario,
         COALESCE(bool_or(tipo = 'ADMINISTRADOR' AND tipo_documento = $3 AND dni = $4), false) AS dni
    FROM usuario
   WHERE id_usuario <> $1
     AND (lower(usuario) = $2
          OR (tipo = 'ADMINISTRADOR' AND tipo_documento = $3 AND dni = $4))`;

/** Una sola sentencia condicionada al estado: un doble envío no activa dos veces. */
const ACTIVAR_CUENTA = `
  UPDATE usuario
     SET usuario = $2,
         contrasena_hash = $3,
         tipo_documento = $4,
         dni = $5,
         nombres = $6,
         apellidos = $7,
         fecha_nacimiento = $8,
         codigo_pais_nacimiento = $9,
         codigo_departamento_nacimiento = $10,
         codigo_municipio_nacimiento = $11,
         direccion_facturacion = NULL,
         genero = $12,
         genero_otro = $13,
         fecha_aceptacion_datos = now(),
         estado = 'ACTIVO',
         intentos_fallidos = 0
   WHERE id_usuario = $1
     AND tipo = 'ADMINISTRADOR'
     AND eliminado = false
     AND estado = 'PENDIENTE_REGISTRO'
RETURNING id_usuario, tipo, usuario, correo, estado, nombres, apellidos, imagen_perfil`;

const GUARDAR_FOTO = `UPDATE usuario SET imagen_perfil = $2 WHERE id_usuario = $1`;

interface FilaCuenta {
  estado: EstadoUsuario;
  contrasena_hash: string;
}

interface FilaActivada {
  id_usuario: string;
  tipo: TipoUsuario;
  usuario: string;
  correo: string;
  estado: EstadoUsuario;
  nombres: string;
  apellidos: string;
  imagen_perfil: string | null;
}

/** CU-07. Sin CAPTCHA; el límite de tamaño y el rol ya los aplicó el controlador. */
@Injectable()
export class CompletarRegistroService {
  private readonly logger = new Logger(CompletarRegistroService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
    private readonly servicioUsuarios: UsuariosService,
    private readonly ubicaciones: UbicacionesService,
  ) {}

  async completar(
    idUsuario: string,
    dto: CompletarRegistroDto,
    imagen?: ArchivoImagen,
  ): Promise<CompletarRegistroRespuestaDto> {
    // 1. La imagen se valida antes de guardar nada (CU-07, excepción 5).
    if (imagen) {
      this.almacenamiento.validarImagenPerfil(imagen);
    }

    // 2. Solo una cuenta pendiente completa su registro, una vez.
    const cuentas = await this.dataSource.query<FilaCuenta[]>(LEER_CUENTA, [
      idUsuario,
    ]);
    const cuenta = cuentas[0];
    if (!cuenta || cuenta.estado !== EstadoUsuario.PENDIENTE_REGISTRO) {
      throw this.yaCompleto();
    }

    // 3. La contraseña nueva no puede ser la temporal.
    if (await verificar(cuenta.contrasena_hash, dto.contrasena)) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        'Revisa los datos enviados.',
        [{ campo: 'contrasena', mensaje: MENSAJE_IGUAL_A_TEMPORAL }],
      );
    }

    // 4. Lugar de nacimiento (400 antes que los 409) y repetidos, todos de una vez.
    await this.ubicaciones.validarLugarNacimiento(
      dto.paisNacimiento,
      dto.departamentoNacimiento,
      dto.municipioNacimiento,
    );
    await this.verificarUnicidad(idUsuario, dto);

    // 5. Un único UPDATE condicionado al estado.
    const fila = await this.activar(idUsuario, dto);
    const usuario = {
      idUsuario: fila.id_usuario,
      tipo: fila.tipo,
      usuario: fila.usuario,
      correo: fila.correo,
      estado: fila.estado,
      nombres: fila.nombres,
      apellidos: fila.apellidos,
      imagenPerfil: fila.imagen_perfil,
    } as Usuario;

    // 6. La foto va después: si falla, la cuenta queda activa sin foto.
    const urlFoto = imagen ? await this.guardarFoto(idUsuario, imagen) : null;
    if (urlFoto) {
      usuario.imagenPerfil = urlFoto;
    }
    return {
      usuario: this.servicioUsuarios.aUsuarioYo(usuario),
      fotoGuardada: imagen ? urlFoto !== null : null,
    };
  }

  private async verificarUnicidad(
    idUsuario: string,
    dto: CompletarRegistroDto,
  ): Promise<void> {
    const filas = await this.dataSource.query<Record<CampoRepetido, boolean>[]>(
      CONSULTA_REPETIDOS,
      [idUsuario, dto.usuario, dto.tipoDocumento, dto.dni],
    );
    const campos = (['dni', 'usuario'] as const).filter(
      (campo) => filas[0]?.[campo],
    );
    if (campos.length > 0) {
      throw this.datoRepetido(campos);
    }
  }

  private async activar(
    idUsuario: string,
    dto: CompletarRegistroDto,
  ): Promise<FilaActivada> {
    const hash = await generarHash(dto.contrasena);
    try {
      const resultado = await this.dataSource.query<[FilaActivada[], number]>(
        ACTIVAR_CUENTA,
        [
          idUsuario,
          dto.usuario,
          hash,
          dto.tipoDocumento,
          dto.dni,
          dto.nombres,
          dto.apellidos,
          dto.fechaNacimiento,
          dto.paisNacimiento,
          dto.departamentoNacimiento ?? null,
          dto.municipioNacimiento ?? null,
          dto.genero,
          dto.genero === Genero.OTRO ? (dto.generoOtro ?? null) : null,
        ],
      );
      const filas = resultado[0];
      if (filas.length === 0) {
        throw this.yaCompleto();
      }
      return filas[0];
    } catch (error) {
      // Carrera: otra cuenta ganó el usuario o el documento entre la consulta y el UPDATE.
      const campo = this.campoDeIndiceUnico(error);
      if (campo) {
        throw this.datoRepetido([campo]);
      }
      throw error;
    }
  }

  /** La cuenta ya está activa: si la foto falla, solo se avisa. Sin datos personales en el log. */
  private async guardarFoto(
    idUsuario: string,
    imagen: ArchivoImagen,
  ): Promise<string | null> {
    let url: string | undefined;
    try {
      url = (await this.almacenamiento.guardarImagenPerfil(imagen)).url;
      await this.dataSource.query(GUARDAR_FOTO, [idUsuario, url]);
      return url;
    } catch {
      this.logger.warn(
        'No se pudo guardar la foto de perfil al completar un registro.',
      );
      if (url) {
        await this.almacenamiento.borrar(url).catch(() => undefined);
      }
      return null;
    }
  }

  private campoDeIndiceUnico(error: unknown): CampoRepetido | null {
    if (!(error instanceof QueryFailedError)) {
      return null;
    }
    const origen = error.driverError as
      { code?: string; constraint?: string } | undefined;
    if (origen?.code !== '23505') {
      return null;
    }
    return CAMPO_POR_INDICE[origen.constraint ?? ''] ?? null;
  }

  private datoRepetido(campos: CampoRepetido[]): ErrorApi {
    const errores: ErrorCampo[] = campos.map((campo) => ({
      campo,
      mensaje: MENSAJES_REPETIDO[campo],
    }));
    return new ErrorApi(
      409,
      CODIGOS_ERROR.DATO_REPETIDO,
      'Algunos datos ya están registrados.',
      errores,
    );
  }

  private yaCompleto(): ErrorApi {
    return new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, MENSAJE_YA_ACTIVA);
  }
}
