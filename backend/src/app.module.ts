import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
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

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.getOrThrow<string>('DB_HOST'),
        port: Number(config.getOrThrow('DB_PORT')),
        username: config.getOrThrow<string>('DB_USER'),
        password: config.getOrThrow<string>('DB_PASSWORD'),
        database: config.getOrThrow<string>('DB_NAME'),
        ssl:
          config.getOrThrow<string>('DB_SSL') === 'true'
            ? { rejectUnauthorized: false }
            : false,
        autoLoadEntities: true,
        synchronize: false, // el esquema solo cambia con migraciones
      }),
    }),
    UsuariosModule,
    UbicacionesModule,
    VuelosModule,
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
