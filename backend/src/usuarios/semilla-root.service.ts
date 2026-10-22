import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { generarHash } from '../common/seguridad/contrasenas';
import { esContrasenaValida } from '../common/validaciones/contrasena';
import { esCorreoValido } from '../common/validaciones/correo';
import {
  esUsuarioReservado,
  esUsuarioValido,
} from '../common/validaciones/usuario';
import { Usuario } from './entities/usuario.entity';

/**
 * Semilla idempotente de root. Los errores detienen el arranque y nunca
 * incluyen la contraseña ni su hash.
 */
@Injectable()
export class SemillaRootService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SemillaRootService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.sembrar();
  }

  async sembrar(): Promise<void> {
    const usuario = this.config
      .getOrThrow<string>('ROOT_USUARIO')
      .trim()
      .toLowerCase();
    const correo = this.config
      .getOrThrow<string>('ROOT_CORREO')
      .trim()
      .toLowerCase();
    const contrasena = this.config.getOrThrow<string>('ROOT_PASSWORD_INICIAL');

    if (
      !esUsuarioValido(usuario) ||
      (esUsuarioReservado(usuario) && usuario !== 'root')
    ) {
      throw new Error(
        'El usuario de root (ROOT_USUARIO) no es válido: debe tener de 4 a 30 caracteres (letras, números, punto, guion o guion bajo), empezar y terminar con letra o número, y no ser una palabra reservada.',
      );
    }
    if (!esCorreoValido(correo)) {
      throw new Error(
        'El correo de root (ROOT_CORREO) no tiene un formato válido o supera los 254 caracteres.',
      );
    }
    if (!esContrasenaValida(contrasena)) {
      throw new Error(
        'La contraseña inicial de root (ROOT_PASSWORD_INICIAL) no es válida: debe tener de 8 a 64 caracteres, con mayúscula, minúscula, número y un carácter especial, y sin caracteres de control.',
      );
    }

    let existentes: Usuario[];
    try {
      existentes = await this.usuarios.find({
        where: [{ usuario }, { correo }, { tipo: TipoUsuario.ROOT }],
      });
    } catch (error) {
      if ((error as { code?: string }).code === '42P01') {
        throw new Error(
          'La tabla usuario no existe. Aplica las migraciones con `npm run db:preparar`.',
        );
      }
      throw error;
    }

    const root = existentes.find((u) => u.tipo === TipoUsuario.ROOT);
    const otros = existentes.filter((u) => u.tipo !== TipoUsuario.ROOT);
    if (otros.some((u) => u.usuario === usuario)) {
      throw new Error(
        'El usuario de root (ROOT_USUARIO) ya lo usa otra cuenta. Elige otro.',
      );
    }
    if (otros.some((u) => u.correo === correo)) {
      throw new Error(
        'El correo de root (ROOT_CORREO) ya lo usa otra cuenta. Elige otro.',
      );
    }

    if (!root) {
      await this.usuarios.save(
        this.usuarios.create({
          tipo: TipoUsuario.ROOT,
          usuario,
          correo,
          contrasenaHash: await generarHash(contrasena),
          estado: EstadoUsuario.ACTIVO,
        }),
      );
      this.logger.log('Cuenta root creada.');
      return;
    }

    if (root.usuario !== usuario || root.correo !== correo) {
      await this.usuarios.update(root.idUsuario, { usuario, correo });
      this.logger.log('Usuario y correo de root sincronizados.');
    }
  }
}
