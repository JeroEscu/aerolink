import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { CorreoService } from '../correo/correo.service';
import { plantillaRecuperacion } from '../correo/plantillas/recuperacion';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { generarHash } from '../common/seguridad/contrasenas';
import { EnlaceValidoDto, MensajeDto } from './dto/recuperacion-respuesta.dto';

/** Máximo de solicitudes elegibles por cuenta en la última hora. */
export const MAXIMO_SOLICITUDES_POR_HORA = 3;
const VIGENCIA_MS = 60 * 60 * 1000;

export const MENSAJE_SOLICITUD =
  'Si el correo pertenece a una cuenta habilitada, te enviamos un enlace para restablecer la contraseña.';
export const MENSAJE_RESTABLECIDA =
  'Tu contraseña se actualizó. Ya puedes iniciar sesión.';
export const MENSAJE_ENLACE_INVALIDO =
  'El enlace no es válido o ya venció. Solicita uno nuevo.';

/** En la base solo vive el SHA-256 (hex) del token. */
export function hashDeToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

interface FilaCuenta {
  id_usuario: string;
  correo: string;
}

interface FilaEnlace {
  id_recuperacion: string;
  id_usuario: string;
  estado: EstadoUsuario;
  eliminado: boolean;
}

const BUSCAR_CUENTA_ELEGIBLE = `
  SELECT id_usuario, correo
    FROM usuario
   WHERE lower(correo) = $1
     AND estado IN ('ACTIVO', 'BLOQUEADO')
     AND eliminado = false`;

/** Bloquea la cuenta para que dos solicitudes simultáneas no superen el límite. */
const BLOQUEAR_CUENTA = `SELECT id_usuario FROM usuario WHERE id_usuario = $1 FOR UPDATE`;

const CONTAR_RECIENTES = `
  SELECT count(*)::int AS total
    FROM recuperacion_contrasena
   WHERE id_usuario = $1 AND fecha_creacion > $2`;

const INVALIDAR_VIGENTES = `
  UPDATE recuperacion_contrasena
     SET usado = true
   WHERE id_usuario = $1 AND usado = false`;

const CREAR_ENLACE = `
  INSERT INTO recuperacion_contrasena (id_usuario, token_hash, fecha_creacion, fecha_expiracion)
  VALUES ($1, $2, $3, $4)`;

/** Enlace vigente de una cuenta habilitada; con `FOR UPDATE OF r` evita el doble uso. */
const BUSCAR_ENLACE = `
  SELECT r.id_recuperacion, r.id_usuario, u.estado, u.eliminado
    FROM recuperacion_contrasena r
    JOIN usuario u ON u.id_usuario = r.id_usuario
   WHERE r.token_hash = $1 AND r.usado = false AND r.fecha_expiracion > $2`;

const CAMBIAR_CONTRASENA = `
  UPDATE usuario
     SET contrasena_hash = $2,
         intentos_fallidos = 0,
         estado = CASE WHEN estado = 'BLOQUEADO' THEN 'ACTIVO' ELSE estado END
   WHERE id_usuario = $1`;

const CONSUMIR_ENLACES = `
  UPDATE recuperacion_contrasena SET usado = true WHERE id_usuario = $1`;

/** CU-03. El CAPTCHA de la solicitud ya lo aplicó el controlador. */
@Injectable()
export class RecuperacionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  /** Siempre devuelve el mismo cuerpo, exista o no el correo. */
  async solicitar(correo: string): Promise<MensajeDto> {
    const normalizado = correo.trim().toLowerCase();
    const cuentas = await this.dataSource.query<FilaCuenta[]>(
      BUSCAR_CUENTA_ELEGIBLE,
      [normalizado],
    );
    if (cuentas.length > 0) {
      const token = await this.crearEnlace(cuentas[0].id_usuario);
      if (token) {
        const plantilla = plantillaRecuperacion(this.enlaceDe(token));
        // No se espera: la respuesta no debe depender del correo.
        this.correo.enviar({
          para: cuentas[0].correo,
          asunto: plantilla.asunto,
          html: plantilla.html,
        });
      }
    }
    return { mensaje: MENSAJE_SOLICITUD };
  }

  async verificar(token: string): Promise<EnlaceValidoDto> {
    const filas = await this.dataSource.query<FilaEnlace[]>(BUSCAR_ENLACE, [
      hashDeToken(token),
      new Date(),
    ]);
    if (filas.length === 0 || !this.cuentaHabilitada(filas[0])) {
      throw this.enlaceInvalido();
    }
    return { valido: true };
  }

  async restablecer(token: string, contrasena: string): Promise<MensajeDto> {
    const hashContrasena = await generarHash(contrasena);
    const hashToken = hashDeToken(token);
    await this.dataSource.transaction(async (manager) => {
      const filas = await manager.query<FilaEnlace[]>(
        `${BUSCAR_ENLACE} FOR UPDATE OF r`,
        [hashToken, new Date()],
      );
      if (filas.length === 0 || !this.cuentaHabilitada(filas[0])) {
        throw this.enlaceInvalido();
      }
      const idUsuario = filas[0].id_usuario;
      await manager.query(CAMBIAR_CONTRASENA, [idUsuario, hashContrasena]);
      await manager.query(CONSUMIR_ENLACES, [idUsuario]);
    });
    return { mensaje: MENSAJE_RESTABLECIDA };
  }

  /**
   * Invalida los enlaces vigentes y crea uno nuevo. Devuelve el token en claro,
   * o `null` si la cuenta ya alcanzó el límite por hora.
   */
  private async crearEnlace(idUsuario: string): Promise<string | null> {
    const token = randomBytes(32).toString('base64url');
    const ahora = new Date();
    const creado = await this.dataSource.transaction(
      async (manager: EntityManager) => {
        await manager.query(BLOQUEAR_CUENTA, [idUsuario]);
        const [{ total }] = await manager.query<{ total: number }[]>(
          CONTAR_RECIENTES,
          [idUsuario, new Date(ahora.getTime() - VIGENCIA_MS)],
        );
        if (total >= MAXIMO_SOLICITUDES_POR_HORA) {
          return false;
        }
        await manager.query(INVALIDAR_VIGENTES, [idUsuario]);
        await manager.query(CREAR_ENLACE, [
          idUsuario,
          hashDeToken(token),
          ahora,
          new Date(ahora.getTime() + VIGENCIA_MS),
        ]);
        return true;
      },
    );
    return creado ? token : null;
  }

  /** Se revalida el estado al usar el enlace. */
  private cuentaHabilitada(fila: FilaEnlace): boolean {
    return (
      !fila.eliminado &&
      (fila.estado === EstadoUsuario.ACTIVO ||
        fila.estado === EstadoUsuario.BLOQUEADO)
    );
  }

  private enlaceDe(token: string): string {
    const base = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');
    return `${base}/restablecer-contrasena?token=${encodeURIComponent(token)}`;
  }

  private enlaceInvalido(): ErrorApi {
    return new ErrorApi(
      400,
      CODIGOS_ERROR.ENLACE_INVALIDO,
      MENSAJE_ENLACE_INVALIDO,
    );
  }
}
