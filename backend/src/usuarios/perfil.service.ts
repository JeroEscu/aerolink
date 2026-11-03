import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { Genero } from '../common/enums/genero.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import {
  MENSAJE_DIRECCION_INVALIDA,
  esDireccionValida,
} from '../common/validaciones/datos-personales';
import { EditarPerfilDto, MENSAJE_CORREO_FIJO } from './dto/editar-perfil.dto';
import { PerfilDto } from './dto/perfil.dto';
import { Cliente } from './entities/cliente.entity';
import { Usuario } from './entities/usuario.entity';

/** Imagen que entrega multer (memoria). */
export interface ArchivoImagen {
  buffer: Buffer;
  size: number;
}

export const MENSAJE_ADMIN_SIN_DIRECCION =
  'Los administradores no tienen dirección de facturación.';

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
    if (dto.correo !== undefined) {
      // El DTO ya lo rechaza; esto cubre un valor null que class-validator omite.
      throw this.errorCampo('correo', MENSAJE_CORREO_FIJO);
    }
    if (actual.tipo === TipoUsuario.CLIENTE) {
      if (!esDireccionValida(dto.direccionFacturacion)) {
        throw this.errorCampo(
          'direccionFacturacion',
          MENSAJE_DIRECCION_INVALIDA,
        );
      }
    } else if (dto.direccionFacturacion !== undefined) {
      throw this.errorCampo(
        'direccionFacturacion',
        MENSAJE_ADMIN_SIN_DIRECCION,
      );
    }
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
      this.almacenamiento.validarImagenSubida(imagen);
    }

    const usuario = await this.cargar(actual.id);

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
            ...(actual.tipo === TipoUsuario.CLIENTE
              ? { direccionFacturacion: dto.direccionFacturacion }
              : {}),
            genero: dto.genero,
            // ck_usuario_genero_otro: solo se guarda con el género OTRO.
            generoOtro:
              dto.genero === Genero.OTRO ? (dto.generoOtro ?? null) : null,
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

  private errorCampo(campo: string, mensaje: string): ErrorApi {
    return new ErrorApi(
      400,
      CODIGOS_ERROR.VALIDACION,
      'Revisa los datos enviados.',
      [{ campo, mensaje }],
    );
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

  /** DTO de salida: sin hash ni datos internos. */
  private aPerfil(usuario: Usuario, suscrito: boolean | null): PerfilDto {
    return {
      tipoDocumento: usuario.tipoDocumento,
      dni: usuario.dni,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      fechaNacimiento: usuario.fechaNacimiento,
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
