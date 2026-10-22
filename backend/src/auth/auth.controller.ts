import {
  Body,
  Controller,
  HttpCode,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ThrottlerGuard } from '@nestjs/throttler';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { TAMANO_MAXIMO_BYTES } from '../almacenamiento/almacenamiento.service';
import { CaptchaGuard } from '../captcha/captcha.guard';
import { PermitirPendiente } from './decoradores/permitir-pendiente.decorator';
import { Publico } from './decoradores/publico.decorator';
import { Roles } from './decoradores/roles.decorator';
import { UsuarioActual } from './decoradores/usuario-actual.decorator';
import { CambioContrasenaService } from './cambio-contrasena.service';
import { CompletarRegistroService } from './completar-registro.service';
import { CambiarContrasenaDto } from './dto/cambiar-contrasena.dto';
import { CompletarRegistroDto } from './dto/completar-registro.dto';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto';
import { EnlaceValidoDto, MensajeDto } from './dto/recuperacion-respuesta.dto';
import { RegistroDto } from './dto/registro.dto';
import { RestablecerContrasenaDto } from './dto/restablecer-contrasena.dto';
import {
  CompletarRegistroRespuestaDto,
  RegistroRespuestaDto,
  SesionDto,
  TokenDto,
} from './dto/sesion.dto';
import { SolicitarRecuperacionDto } from './dto/solicitar-recuperacion.dto';
import { TokenRecuperacionDto } from './dto/token-recuperacion.dto';
import { InicioSesionService } from './inicio-sesion.service';
import { RecuperacionService } from './recuperacion.service';
import { RegistroService } from './registro.service';
import { TokensService } from './tokens.service';
import type { UsuarioAutenticado } from './usuario-autenticado';

/**
 * Rutas de acceso. Límite de peticiones por IP en todas; el CAPTCHA
 * va en cada ruta que lo exige. Controlador delgado: la lógica está en los servicios.
 */
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly registro: RegistroService,
    private readonly inicioSesion: InicioSesionService,
    private readonly tokens: TokensService,
    private readonly recuperacion: RecuperacionService,
    private readonly cambioContrasena: CambioContrasenaService,
    private readonly completarRegistro: CompletarRegistroService,
  ) {}

  /** CU-02. Credenciales malas responden 401 sin token: el interceptor no cierra sesión. */
  @Publico()
  @UseGuards(CaptchaGuard)
  @HttpCode(200)
  @Post('iniciar-sesion')
  iniciarSesion(@Body() dto: IniciarSesionDto): Promise<SesionDto> {
    return this.inicioSesion.iniciarSesion(dto);
  }

  /**
   * CU-09. El guard global ya validó el token y leyó la cuenta de la base
   * ; solo se emite uno nuevo. Un administrador pendiente puede renovar.
   */
  @PermitirPendiente()
  @HttpCode(200)
  @Post('renovar')
  renovar(@UsuarioActual() actual: UsuarioAutenticado): Promise<TokenDto> {
    return this.tokens.emitir(actual.id);
  }

  /** CU-03. Respuesta genérica siempre; el CAPTCHA es lo único que puede fallar. */
  @Publico()
  @UseGuards(CaptchaGuard)
  @HttpCode(200)
  @Post('recuperar-contrasena')
  recuperarContrasena(
    @Body() dto: SolicitarRecuperacionDto,
  ): Promise<MensajeDto> {
    return this.recuperacion.solicitar(dto.correo);
  }

  /** El token viaja en el cuerpo para que no quede en los registros de acceso. */
  @Publico()
  @HttpCode(200)
  @Post('restablecer-contrasena/verificar')
  verificarEnlace(@Body() dto: TokenRecuperacionDto): Promise<EnlaceValidoDto> {
    return this.recuperacion.verificar(dto.token);
  }

  @Publico()
  @HttpCode(200)
  @Post('restablecer-contrasena')
  restablecerContrasena(
    @Body() dto: RestablecerContrasenaDto,
  ): Promise<MensajeDto> {
    return this.recuperacion.restablecer(dto.token, dto.contrasena);
  }

  /**
   * CU-04. Cualquier cuenta autenticada, también root; un administrador pendiente
   * queda fuera por el guard global. Una actual incorrecta responde 400,
   * nunca 401, para que el interceptor no cierre la sesión.
   */
  @HttpCode(200)
  @Post('cambiar-contrasena')
  cambiarContrasena(
    @UsuarioActual() actual: UsuarioAutenticado,
    @Body() dto: CambiarContrasenaDto,
  ): Promise<MensajeDto> {
    return this.cambioContrasena.cambiar(actual.id, dto);
  }

  /** CU-01. Los guards corren antes del interceptor: sin CAPTCHA válido no se lee el archivo. */
  @Publico()
  @UseGuards(CaptchaGuard)
  @Post('registro')
  @UseInterceptors(
    FileInterceptor('imagen', {
      limits: { fileSize: TAMANO_MAXIMO_BYTES, files: 1 },
    }),
  )
  registrar(
    @Body() dto: RegistroDto,
    @UploadedFile() imagen?: Express.Multer.File,
  ): Promise<RegistroRespuestaDto> {
    return this.registro.registrar(dto, imagen);
  }

  /**
   * CU-07. Solo un administrador (pendiente o no: el servicio responde 409 si ya
   * no está pendiente). Sin CAPTCHA: la persona ya está autenticada. El
   * token no cambia.
   */
  @PermitirPendiente()
  @Roles(TipoUsuario.ADMINISTRADOR)
  @HttpCode(200)
  @Post('completar-registro')
  @UseInterceptors(
    FileInterceptor('imagen', {
      limits: { fileSize: TAMANO_MAXIMO_BYTES, files: 1 },
    }),
  )
  completar(
    @UsuarioActual() actual: UsuarioAutenticado,
    @Body() dto: CompletarRegistroDto,
    @UploadedFile() imagen?: Express.Multer.File,
  ): Promise<CompletarRegistroRespuestaDto> {
    return this.completarRegistro.completar(actual.id, dto, imagen);
  }
}
