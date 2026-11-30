import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { UsuarioYoDto } from './dto/usuario-yo.dto';
import { Usuario } from './entities/usuario.entity';

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  async obtenerYo(idUsuario: string): Promise<UsuarioYoDto> {
    const usuario = await this.usuarios.findOne({ where: { idUsuario } });
    if (!usuario) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        'No se encontró el usuario.',
      );
    }
    return this.aUsuarioYo(usuario);
  }

  /**
   * RC4: guarda la hora actual como última actividad del usuario. Solo al iniciar
   * sesión y al renovarla; una búsqueda o abrir una página no la cambian. SQL
   * parametrizado (SEG-2).
   */
  async registrarActividad(idUsuario: string): Promise<void> {
    await this.usuarios.query(
      'UPDATE usuario SET fecha_ultima_actividad = now() WHERE id_usuario = $1',
      [idUsuario],
    );
  }

  /** DTO de salida: sin hash ni datos que no necesita el cliente. */
  aUsuarioYo(usuario: Usuario): UsuarioYoDto {
    return {
      id: usuario.idUsuario,
      usuario:
        usuario.estado === EstadoUsuario.PENDIENTE_REGISTRO
          ? null
          : usuario.usuario,
      correo: usuario.correo,
      tipo: usuario.tipo,
      estado: usuario.estado,
      // `?? null`: una entidad recién guardada deja sin definir las columnas que no se enviaron.
      nombres: usuario.nombres ?? null,
      apellidos: usuario.apellidos ?? null,
      imagenPerfil: usuario.imagenPerfil ?? null,
    };
  }
}
