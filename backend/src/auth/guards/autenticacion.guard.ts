import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CODIGOS_ERROR } from '../../common/errores/codigos-error';
import { ErrorApi } from '../../common/errores/error-api';
import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { IDENTIDAD_OPCIONAL } from '../decoradores/identidad-opcional.decorator';
import { ES_PUBLICO } from '../decoradores/publico.decorator';
import { PERMITIR_PENDIENTE } from '../decoradores/permitir-pendiente.decorator';
import { PeticionAutenticada } from '../usuario-autenticado';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * En cada petición protegida: verifica el JWT y lee estado y tipo de la
 * base. El rol del token no se usa.
 */
@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ES_PUBLICO, objetivos)) {
      if (
        this.reflector.getAllAndOverride<boolean>(IDENTIDAD_OPCIONAL, objetivos)
      ) {
        await this.identificarSiPuede(
          contexto.switchToHttp().getRequest<PeticionAutenticada>(),
        );
      }
      return true;
    }

    const peticion = contexto.switchToHttp().getRequest<PeticionAutenticada>();
    const id = await this.leerId(peticion);

    const usuario = await this.usuarios.findOne({ where: { idUsuario: id } });
    if (
      !usuario ||
      usuario.eliminado ||
      usuario.estado === EstadoUsuario.BLOQUEADO ||
      usuario.estado === EstadoUsuario.DESACTIVADO
    ) {
      throw new ErrorApi(
        401,
        CODIGOS_ERROR.CUENTA_NO_DISPONIBLE,
        'Tu cuenta no está disponible.',
      );
    }

    const permitePendiente = this.reflector.getAllAndOverride<boolean>(
      PERMITIR_PENDIENTE,
      objetivos,
    );
    if (
      usuario.estado === EstadoUsuario.PENDIENTE_REGISTRO &&
      !permitePendiente
    ) {
      throw new ErrorApi(
        403,
        CODIGOS_ERROR.REGISTRO_PENDIENTE,
        'Debes completar tu registro para continuar.',
      );
    }

    peticion.usuario = {
      id: usuario.idUsuario,
      tipo: usuario.tipo,
      estado: usuario.estado,
    };
    return true;
  }

  /**
   * Ruta pública con identidad opcional: pone `peticion.usuario` solo si el
   * token es válido y la cuenta está ACTIVO y no eliminada. Cualquier otro caso
   * (sin token, vencido, bloqueada, pendiente, error al leer) queda como
   * visitante; nunca lanza.
   */
  private async identificarSiPuede(
    peticion: PeticionAutenticada,
  ): Promise<void> {
    try {
      const id = await this.leerId(peticion);
      const usuario = await this.usuarios.findOne({ where: { idUsuario: id } });
      if (
        usuario &&
        !usuario.eliminado &&
        usuario.estado === EstadoUsuario.ACTIVO
      ) {
        peticion.usuario = {
          id: usuario.idUsuario,
          tipo: usuario.tipo,
          estado: usuario.estado,
        };
      }
    } catch {
      // Visitante: la búsqueda pública no responde 401 por un token inservible.
    }
  }

  private async leerId(peticion: PeticionAutenticada): Promise<string> {
    const [esquema, token] = (peticion.headers.authorization ?? '').split(' ');
    if (esquema !== 'Bearer' || !token) {
      throw this.noAutenticado();
    }
    try {
      const carga = await this.jwt.verifyAsync<{
        sub?: unknown;
        prp?: unknown;
      }>(token, { algorithms: ['HS256'] });
      // Un token con propósito (el de check-in) nunca es de sesión (plan 022 §4.1).
      if (
        carga.prp !== undefined ||
        typeof carga.sub !== 'string' ||
        !UUID.test(carga.sub)
      ) {
        throw new Error('sub inválido');
      }
      return carga.sub;
    } catch {
      throw this.noAutenticado();
    }
  }

  private noAutenticado(): ErrorApi {
    return new ErrorApi(
      401,
      CODIGOS_ERROR.NO_AUTENTICADO,
      'Debes iniciar sesión para continuar.',
    );
  }
}
