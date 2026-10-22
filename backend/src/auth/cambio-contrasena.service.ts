import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { generarHash, verificar } from '../common/seguridad/contrasenas';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { CambiarContrasenaDto } from './dto/cambiar-contrasena.dto';
import { MensajeDto } from './dto/recuperacion-respuesta.dto';

export const MENSAJE_CONTRASENA_ACTUALIZADA = 'Tu contraseña se actualizó.';
export const MENSAJE_ACTUAL_INCORRECTA = 'La contraseña actual es incorrecta.';
export const MENSAJE_NUEVA_IGUAL =
  'La contraseña nueva debe ser distinta de la actual.';

/**
 * CU-04, cambio de contraseña (cliente, administrador y root). El formato y la
 * coincidencia con la repetición ya los validó el DTO.
 */
@Injectable()
export class CambioContrasenaService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  async cambiar(
    idUsuario: string,
    dto: CambiarContrasenaDto,
  ): Promise<MensajeDto> {
    const cuenta = await this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.contrasenaHash')
      .where('u.idUsuario = :idUsuario', { idUsuario })
      .getOne();
    if (!cuenta) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        'No se encontró el usuario.',
      );
    }

    // 400 y no 401: un 401 con token cierra la sesión en el frontend. No suma
    // intentos fallidos (RNF-04 cuenta solo los inicios de sesión).
    if (!(await verificar(cuenta.contrasenaHash, dto.contrasenaActual))) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.CONTRASENA_ACTUAL_INCORRECTA,
        MENSAJE_ACTUAL_INCORRECTA,
        [{ campo: 'contrasenaActual', mensaje: MENSAJE_ACTUAL_INCORRECTA }],
      );
    }

    // La nueva debe ser distinta de la actual.
    if (await verificar(cuenta.contrasenaHash, dto.contrasenaNueva)) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        'Revisa los datos enviados.',
        [{ campo: 'contrasenaNueva', mensaje: MENSAJE_NUEVA_IGUAL }],
      );
    }

    // Los tokens no se tocan.
    await this.usuarios.update(
      { idUsuario },
      { contrasenaHash: await generarHash(dto.contrasenaNueva) },
    );
    return { mensaje: MENSAJE_CONTRASENA_ACTUALIZADA };
  }
}
