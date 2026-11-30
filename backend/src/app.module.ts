import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { opcionesTypeOrm } from './database/opciones-typeorm';
import { validarEntorno } from './common/config/validar-entorno';
import { CaptchaModule } from './captcha/captcha.module';
import { CorreoModule } from './correo/correo.module';
import { FiltroErrores } from './common/errores/filtro-errores';
import { AlmacenamientoModule } from './almacenamiento/almacenamiento.module';
import { AdministradoresModule } from './administradores/administradores.module';
import { AuthModule } from './auth/auth.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { UbicacionesModule } from './ubicaciones/ubicaciones.module';
import { NoticiasModule } from './noticias/noticias.module';
import { VuelosModule } from './vuelos/vuelos.module';
import { FinanzasModule } from './finanzas/finanzas.module';
import { ReservasModule } from './reservas/reservas.module';
import { CheckInModule } from './check-in/check-in.module';
import { MensajeriaModule } from './mensajeria/mensajeria.module';
import { ChatbotModule } from './chatbot/chatbot.module';
import { RecomendacionesModule } from './recomendaciones/recomendaciones.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => opcionesTypeOrm(config),
    }),
    UsuariosModule,
    UbicacionesModule,
    VuelosModule,
    FinanzasModule,
    ReservasModule,
    CheckInModule,
    MensajeriaModule,
    ChatbotModule,
    RecomendacionesModule,
    NoticiasModule,
    AuthModule,
    AdministradoresModule,
    CorreoModule,
    AlmacenamientoModule,
    CaptchaModule,
    // Límite de 10 solicitudes por minuto por IP; se aplica con @UseGuards(ThrottlerGuard)
    // en las rutas /auth, no de forma global.
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 10 }]),
  ],
  controllers: [AppController],
  providers: [{ provide: APP_FILTER, useClass: FiltroErrores }],
})
export class AppModule {}
