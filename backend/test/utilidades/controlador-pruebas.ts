import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { IsEmail, IsInt, IsString, Min } from 'class-validator';
import { PermitirPendiente } from '../../src/auth/decoradores/permitir-pendiente.decorator';
import { Publico } from '../../src/auth/decoradores/publico.decorator';
import { Roles } from '../../src/auth/decoradores/roles.decorator';
import { TipoUsuario } from '../../src/common/enums/tipo-usuario.enum';
import { CaptchaGuard } from '../../src/captcha/captcha.guard';
import { CorreoService } from '../../src/correo/correo.service';
import { plantillaBase } from '../../src/correo/plantillas/base';

class DtoPrueba {
  @IsEmail({}, { message: 'El correo no tiene un formato válido.' })
  correo: string;

  @IsInt({ message: 'La edad debe ser un número entero.' })
  @Min(18, { message: 'La edad mínima es 18 años.' })
  edad: number;
}

class DtoCorreo {
  @IsEmail({}, { message: 'El correo no tiene un formato válido.' })
  para: string;
}

class DtoSinMensaje {
  @IsString()
  nombre: string;
}

/** Rutas solo para pruebas e2e; no existen en la aplicación real. */
@Controller('pruebas')
export class ControladorPruebas {
  constructor(private readonly correo: CorreoService) {}

  @Publico()
  @Post('correo')
  enviarCorreo(@Body() dto: DtoCorreo) {
    this.correo.enviar({
      para: dto.para,
      asunto: 'Correo de prueba',
      html: plantillaBase({ titulo: 'Prueba', parrafos: ['Hola <Ana>'] }),
    });
    return { ok: true };
  }

  @Publico()
  @UseGuards(CaptchaGuard)
  @Post('captcha')
  conCaptcha() {
    return { ok: true };
  }

  @Publico()
  @UseGuards(ThrottlerGuard)
  @Get('limitada')
  limitada() {
    return { ok: true };
  }

  @Publico()
  @Post('validacion')
  validar(@Body() dto: DtoPrueba) {
    return { correo: dto.correo };
  }

  @Publico()
  @Post('validacion-sin-mensaje')
  validarSinMensaje(@Body() dto: DtoSinMensaje) {
    return { nombre: dto.nombre };
  }

  @Publico()
  @Get('error-interno')
  errorInterno(): never {
    throw new Error('detalle-interno-secreto: select * from usuario');
  }

  /** Protegida sin más: cualquier cuenta activa. */
  @Get('protegida')
  protegida() {
    return { ok: true };
  }

  @Get('pendiente-permitido')
  @PermitirPendiente()
  pendientePermitido() {
    return { ok: true };
  }

  @Get('solo-root')
  @Roles(TipoUsuario.ROOT)
  soloRoot() {
    return { ok: true };
  }
}
