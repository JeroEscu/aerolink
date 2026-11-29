import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { verificar } from '../common/seguridad/contrasenas';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto';
import { SesionDto, TokenDto } from './dto/sesion.dto';
import { TokensService } from './tokens.service';

const MAXIMO_INTENTOS = 3;

/**
 * Suma el intento y bloquea al tercero en una sola sentencia atómica: dos
 * intentos simultáneos no pierden la cuenta. Solo cuentas ACTIVO.
 */
const SUMAR_INTENTO = `
  UPDATE usuario
     SET intentos_fallidos = intentos_fallidos + 1,
         estado = CASE WHEN intentos_fallidos + 1 >= $2 THEN 'BLOQUEADO' ELSE estado END
   WHERE id_usuario = $1 AND estado = 'ACTIVO' AND eliminado = false
RETURNING estado`;

/** CU-02. El CAPTCHA ya lo aplicó el controlador. Orden: usuario, contraseña, estado. */
@Injectable()
export class InicioSesionService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    private readonly tokens: TokensService,
    private readonly servicioUsuarios: UsuariosService,
  ) {}

  async iniciarSesion(dto: IniciarSesionDto): Promise<SesionDto> {
    // Cualquier cuenta entra con usuario o correo, de cualquier tipo y estado.
    const identificador = dto.identificador.trim().toLowerCase();
    const cuenta = await this.buscar(identificador);
    if (!cuenta) {
      throw new ErrorApi(
        401,
        CODIGOS_ERROR.USUARIO_NO_EXISTE,
        'No existe una cuenta con ese usuario o correo.',
      );
    }

    const correcta = await verificar(cuenta.contrasenaHash, dto.contrasena);
    if (!correcta) {
      throw await this.contrasenaIncorrecta(cuenta);
    }

    if (cuenta.eliminado || cuenta.estado === EstadoUsuario.DESACTIVADO) {
      throw new ErrorApi(
        403,
        CODIGOS_ERROR.CUENTA_NO_DISPONIBLE,
        'Esta cuenta no está disponible.',
      );
    }
    if (cuenta.estado === EstadoUsuario.BLOQUEADO) {
      throw this.cuentaBloqueada();
    }

    if (cuenta.intentosFallidos !== 0) {
      await this.usuarios.update(
        { idUsuario: cuenta.idUsuario },
        { intentosFallidos: 0 },
      );
    }
    await this.servicioUsuarios.registrarActividad(cuenta.idUsuario);
    const sesion = await this.tokens.emitir(cuenta.idUsuario);
    return { ...sesion, usuario: this.servicioUsuarios.aUsuarioYo(cuenta) };
  }

  /** CU-09: renueva la sesión y cuenta como actividad (RC4). */
  async renovar(idUsuario: string): Promise<TokenDto> {
    await this.servicioUsuarios.registrarActividad(idUsuario);
    return this.tokens.emitir(idUsuario);
  }

  private buscar(identificador: string): Promise<Usuario | null> {
    const consulta = this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.contrasenaHash');
    return (
      identificador.includes('@')
        ? consulta.where('lower(u.correo) = :identificador', { identificador })
        : consulta.where('lower(u.usuario) = :identificador', { identificador })
    ).getOne();
  }

  /** Mismo mensaje en todos los estados; solo una cuenta ACTIVO suma intento. */
  private async contrasenaIncorrecta(cuenta: Usuario): Promise<ErrorApi> {
    if (cuenta.estado === EstadoUsuario.ACTIVO && !cuenta.eliminado) {
      const resultado = await this.usuarios.query<
        [{ estado: string }[], number]
      >(SUMAR_INTENTO, [cuenta.idUsuario, MAXIMO_INTENTOS]);
      if (this.estadoDevuelto(resultado) === EstadoUsuario.BLOQUEADO) {
        return this.cuentaBloqueada();
      }
    }
    return new ErrorApi(
      401,
      CODIGOS_ERROR.CONTRASENA_INCORRECTA,
      'La contraseña es incorrecta. Inténtalo de nuevo.',
    );
  }

  /** `query` de un UPDATE en PostgreSQL devuelve `[filas, cantidad]`. */
  private estadoDevuelto(
    resultado: [{ estado: string }[], number],
  ): string | undefined {
    return resultado[0][0]?.estado;
  }

  private cuentaBloqueada(): ErrorApi {
    return new ErrorApi(
      403,
      CODIGOS_ERROR.CUENTA_BLOQUEADA,
      'Tu cuenta está bloqueada. Recupera tu contraseña para volver a entrar.',
    );
  }
}
