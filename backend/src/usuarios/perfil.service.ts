import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { Genero } from '../common/enums/genero.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { EditarPerfilDto } from './dto/editar-perfil.dto';
import { PerfilDto } from './dto/perfil.dto';
import { Cliente } from './entities/cliente.entity';
import { Usuario } from './entities/usuario.entity';

/** Imagen que entrega multer (memoria). */
export interface ArchivoImagen {
  buffer: Buffer;
  size: number;
}

const MENSAJE_CORREO_REPETIDO = 'Ese correo ya está registrado.';

/** CU-04. El límite de tamaño lo aplicó el interceptor y los formatos, el DTO. */
@Injectable()
export class PerfilService {
  private readonly logger = new Logger(PerfilService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    @InjectRepository(Cliente)
    private readonly clientes: Repository<Cliente>,
    private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
  ) {}

  async obtener(idUsuario: string): Promise<PerfilDto> {
    const usuario = await this.cargar(idUsuario);
    return this.aPerfil(usuario, await this.suscripcion(usuario));
  }

  async editar(
    actual: UsuarioAutenticado,
    dto: EditarPerfilDto,
    imagen?: ArchivoImagen,
  ): Promise<PerfilDto> {
    const quitar = dto.quitarImagen === true;

    // Reglas cruzadas.
    if (
      dto.suscritoNoticias !== undefined &&
      actual.tipo !== TipoUsuario.CLIENTE
    ) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        'Revisa los datos enviados.',
        [
          {
            campo: 'suscritoNoticias',
            mensaje: 'Solo los clientes pueden suscribirse a noticias.',
          },
        ],
      );
    }
    if (imagen && quitar) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        'Revisa los datos enviados.',
        [
          {
            campo: 'quitarImagen',
            mensaje: 'No puedes enviar una imagen y quitarla a la vez.',
          },
        ],
      );
    }

    // Imagen: se valida antes de escribir nada.
    if (imagen) {
      this.almacenamiento.validarImagenPerfil(imagen);
    }

    const usuario = await this.cargar(actual.id);
    await this.verificarCorreo(dto.correo, actual.id);

    // Subida: hasta aquí no se escribió nada en la base.
    const urlNueva = imagen ? await this.subir(imagen) : undefined;

    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.update(
          Usuario,
          { idUsuario: actual.id },
          {
            nombres: dto.nombres,
            apellidos: dto.apellidos,
            lugarNacimiento: dto.lugarNacimiento,
            direccionFacturacion: dto.direccionFacturacion,
            genero: dto.genero,
            // ck_usuario_genero_otro: solo se guarda con el género OTRO.
            generoOtro:
              dto.genero === Genero.OTRO ? (dto.generoOtro ?? null) : null,
            correo: dto.correo,
            ...(urlNueva !== undefined
              ? { imagenPerfil: urlNueva }
              : quitar
                ? { imagenPerfil: null }
                : {}),
          },
        );
        // Misma transacción: si algo falla, la suscripción tampoco cambia.
        if (
          actual.tipo === TipoUsuario.CLIENTE &&
          dto.suscritoNoticias !== undefined
        ) {
          await manager.update(
            Cliente,
            { idCliente: actual.id },
            { suscritoNoticias: dto.suscritoNoticias },
          );
        }
      });
    } catch (error) {
      if (urlNueva) {
        await this.borrarSinFallar(urlNueva, 'la imagen recién subida');
      }
      if (this.esCorreoRepetido(error)) {
        throw this.correoRepetido();
      }
      throw error;
    }

    // Archivo anterior: el cambio ya está guardado, así que un fallo solo se avisa.
    if ((urlNueva !== undefined || quitar) && usuario.imagenPerfil) {
      await this.borrarSinFallar(usuario.imagenPerfil, 'la imagen anterior');
    }

    return this.obtener(actual.id);
  }

  private async cargar(idUsuario: string): Promise<Usuario> {
    const usuario = await this.usuarios.findOne({ where: { idUsuario } });
    if (!usuario) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        'No se encontró el usuario.',
      );
    }
    return usuario;
  }

  /** `null` si la cuenta no es de cliente. */
  private async suscripcion(usuario: Usuario): Promise<boolean | null> {
    const cliente = await this.clientes.findOne({
      where: { idCliente: usuario.idUsuario },
    });
    return cliente ? cliente.suscritoNoticias : null;
  }

  /** El correo no puede ser de otra cuenta de ningún tipo; el propio, en otras mayúsculas, sí. */
  private async verificarCorreo(
    correo: string,
    idUsuario: string,
  ): Promise<void> {
    const filas = await this.usuarios.query<unknown[]>(
      `SELECT 1 FROM usuario WHERE lower(correo) = $1 AND id_usuario <> $2 LIMIT 1`,
      [correo.toLowerCase(), idUsuario],
    );
    if (filas.length > 0) {
      throw this.correoRepetido();
    }
  }

  private async subir(imagen: ArchivoImagen): Promise<string> {
    try {
      return (await this.almacenamiento.guardarImagenPerfil(imagen)).url;
    } catch (error) {
      if (error instanceof ErrorApi) {
        throw error;
      }
      // Sin datos personales en el log.
      this.logger.error('No se pudo guardar la imagen de perfil.');
      throw new ErrorApi(
        503,
        CODIGOS_ERROR.ALMACENAMIENTO_NO_DISPONIBLE,
        'No pudimos guardar la imagen. Inténtalo de nuevo.',
      );
    }
  }

  private async borrarSinFallar(url: string, que: string): Promise<void> {
    try {
      await this.almacenamiento.borrar(url);
    } catch {
      this.logger.warn(`No se pudo borrar ${que} del almacenamiento.`);
    }
  }

  private esCorreoRepetido(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }
    const origen = error.driverError as
      { code?: string; constraint?: string } | undefined;
    return (
      origen?.code === '23505' && origen.constraint === 'uq_usuario_correo'
    );
  }

  private correoRepetido(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.DATO_REPETIDO,
      'Algunos datos ya están registrados.',
      [{ campo: 'correo', mensaje: MENSAJE_CORREO_REPETIDO }],
    );
  }

  /** DTO de salida: sin hash ni datos internos. */
  private aPerfil(usuario: Usuario, suscrito: boolean | null): PerfilDto {
    return {
      tipoDocumento: usuario.tipoDocumento,
      dni: usuario.dni,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      fechaNacimiento: usuario.fechaNacimiento,
      lugarNacimiento: usuario.lugarNacimiento,
      direccionFacturacion: usuario.direccionFacturacion,
      genero: usuario.genero,
      generoOtro: usuario.generoOtro,
      correo: usuario.correo,
      usuario: usuario.usuario,
      imagenPerfil: usuario.imagenPerfil,
      suscritoNoticias: suscrito,
    };
  }
}
