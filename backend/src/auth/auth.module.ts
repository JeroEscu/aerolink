import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { CaptchaModule } from '../captcha/captcha.module';
import { CorreoModule } from '../correo/correo.module';
import { UbicacionesModule } from '../ubicaciones/ubicaciones.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AuthController } from './auth.controller';
import { CambioContrasenaService } from './cambio-contrasena.service';
import { CompletarRegistroService } from './completar-registro.service';
import { AutenticacionGuard } from './guards/autenticacion.guard';
import { RolesGuard } from './guards/roles.guard';
import { InicioSesionService } from './inicio-sesion.service';
import { RecuperacionContrasena } from './entities/recuperacion-contrasena.entity';
import { RecuperacionService } from './recuperacion.service';
import { RegistroService } from './registro.service';
import { TokensService } from './tokens.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([RecuperacionContrasena]),
    UsuariosModule,
    UbicacionesModule,
    CaptchaModule,
    CorreoModule,
    AlmacenamientoModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: Number(config.getOrThrow('JWT_EXPIRES_IN_SECONDS')),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    RegistroService,
    CompletarRegistroService,
    InicioSesionService,
    RecuperacionService,
    CambioContrasenaService,
    TokensService,
    // El orden importa: primero se autentica, luego se revisan los roles.
    { provide: APP_GUARD, useClass: AutenticacionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [JwtModule],
})
export class AuthModule {}
