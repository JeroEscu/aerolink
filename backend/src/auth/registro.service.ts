import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { Genero } from '../common/enums/genero.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { generarHash } from '../common/seguridad/contrasenas';
import { Cliente } from '../usuarios/entities/cliente.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { UbicacionesService } from '../ubicaciones/ubicaciones.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { RegistroDto } from './dto/registro.dto';
import { RegistroRespuestaDto } from './dto/sesion.dto';
import { TokensService } from './tokens.service';

/** Imagen que entrega multer (memoria). */
export interface ArchivoImagen {
  buffer: Buffer;
  size: number;
}

type CampoRepetido = 'dni' | 'correo' | 'usuario';

const MENSAJES_REPETIDO: Record<CampoRepetido, string> = {
  dni: 'Ya existe un cliente registrado con ese documento.',
  correo: 'Ese correo ya está registrado.',
  usuario: 'Ese usuario ya está en uso.',
};

/** Índices únicos de la base, para traducir el error 23505 de una carrera. */
const CAMPO_POR_INDICE: Record<string, CampoRepetido> = {
  uq_usuario_documento: 'dni',
  uq_usuario_correo: 'correo',
  uq_usuario_usuario: 'usuario',
};

const CONSULTA_REPETIDOS = `
  SELECT COALESCE(bool_or(lower(correo) = $1), false)  AS correo,
         COALESCE(bool_or(lower(usuario) = $2), false) AS usuario,
         COALESCE(bool_or(tipo = 'CLIENTE' AND tipo_documento = $3 AND dni = $4), false) AS dni
    FROM usuario
   WHERE lower(correo) = $1
      OR lower(usuario) = $2
      OR (tipo = 'CLIENTE' AND tipo_documento = $3 AND dni = $4)`;

/** CU-01. El CAPTCHA y el límite de tamaño ya los aplicó el controlador. */
@Injectable()
export class RegistroService {
  private readonly logger = new Logger(RegistroService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
    private readonly tokens: TokensService,
    private readonly servicioUsuarios: UsuariosService,
    private readonly ubicaciones: UbicacionesService,
  ) {}

  async registrar(
    dto: RegistroDto,
    imagen?: ArchivoImagen,
  ): Promise<RegistroRespuestaDto> {
    // La casilla es obligatoria aunque la petición llegue sin pasar por el frontend.
    if (dto.aceptaTratamientoDatos !== true) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        'Revisa los datos enviados.',
        [
          {
            campo: 'aceptaTratamientoDatos',
            mensaje: 'Debes aceptar el tratamiento de tus datos personales.',
          },
        ],
      );
    }

    // Se valida antes de crear nada (CU-01, excepción 6); se sube después.
    if (imagen) {
      this.almacenamiento.validarImagenSubida(imagen);
    }

    // Los 400 del lugar van antes que los 409 de unicidad.
    await this.ubicaciones.validarLugarNacimiento(
      dto.paisNacimiento,
      dto.departamentoNacimiento,
      dto.municipioNacimiento,
    );
    await this.verificarUnicidad(dto);

    const contrasenaHash = await generarHash(dto.contrasena);
    const usuario = await this.crearCuenta(dto, contrasenaHash);

    const urlFoto = imagen
      ? await this.guardarFoto(usuario.idUsuario, imagen)
      : null;
    const fotoGuardada = imagen ? urlFoto !== null : null;
    // La respuesta lleva la URL guardada: la barra superior muestra la foto sin recargar.
    if (urlFoto) {
      usuario.imagenPerfil = urlFoto;
    }

    const sesion = await this.tokens.emitir(usuario.idUsuario);
    return {
      ...sesion,
      usuario: this.servicioUsuarios.aUsuarioYo(usuario),
      fotoGuardada,
    };
  }

  /** Informa todos los datos repetidos de una vez, en el orden de los pasos del asistente. */
  private async verificarUnicidad(dto: RegistroDto): Promise<void> {
    const filas = await this.usuarios.query<Record<CampoRepetido, boolean>[]>(
      CONSULTA_REPETIDOS,
      [dto.correo, dto.usuario, dto.tipoDocumento, dto.dni],
    );
    const repetidos = filas[0];
    const campos = (['dni', 'correo', 'usuario'] as const).filter(
      (campo) => repetidos?.[campo],
    );
    if (campos.length > 0) {
      throw this.datoRepetido(campos);
    }
  }

  private async crearCuenta(
    dto: RegistroDto,
    contrasenaHash: string,
  ): Promise<Usuario> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const cuenta = await manager.save(
          manager.create(Usuario, {
            tipo: TipoUsuario.CLIENTE,
            usuario: dto.usuario,
            correo: dto.correo,
            contrasenaHash,
            estado: EstadoUsuario.ACTIVO,
            tipoDocumento: dto.tipoDocumento,
            dni: dto.dni,
            nombres: dto.nombres,
            apellidos: dto.apellidos,
            fechaNacimiento: dto.fechaNacimiento,
            codigoPaisNacimiento: dto.paisNacimiento,
            codigoDepartamentoNacimiento: dto.departamentoNacimiento ?? null,
            codigoMunicipioNacimiento: dto.municipioNacimiento ?? null,
            direccionFacturacion: dto.direccionFacturacion,
            genero: dto.genero,
            generoOtro:
              dto.genero === Genero.OTRO ? (dto.generoOtro ?? null) : null,
            fechaAceptacionDatos: new Date(),
          }),
        );
        await manager.save(
          manager.create(Cliente, {
            idCliente: cuenta.idUsuario,
            suscritoNoticias: dto.suscritoNoticias ?? false,
          }),
        );
        return cuenta;
      });
    } catch (error) {
      // Carrera: otro registro ganó entre la consulta y el INSERT.
      const campo = this.campoDeIndiceUnico(error);
      if (campo) {
        throw this.datoRepetido([campo]);
      }
      throw error;
    }
  }

  /** La cuenta ya existe: si la foto falla, solo se avisa. Sin datos personales en el log. */
  private async guardarFoto(
    idUsuario: string,
    imagen: ArchivoImagen,
  ): Promise<string | null> {
    let url: string | undefined;
    try {
      url = (await this.almacenamiento.guardarImagenPerfil(imagen)).url;
      await this.usuarios.update({ idUsuario }, { imagenPerfil: url });
      return url;
    } catch {
      this.logger.warn('No se pudo guardar la foto de perfil de un registro.');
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
}
