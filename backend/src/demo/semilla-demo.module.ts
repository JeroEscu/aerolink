import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { validarEntorno } from '../common/config/validar-entorno';
import { opcionesTypeOrm } from '../database/opciones-typeorm';
import { SemillaDemoService } from './semilla-demo.service';

/**
 * Módulo de `seed:demo`. No importa `AppModule` ni `CorreoModule`: así no se
 * programa la tarea de REALIZADO, no corre la semilla de root y no hay correo (BD-5, D7).
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => opcionesTypeOrm(config),
    }),
    AlmacenamientoModule,
  ],
  providers: [SemillaDemoService],
})
export class SemillaDemoModule {}
