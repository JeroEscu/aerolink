import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { validarEntorno } from '../common/config/validar-entorno';
import { opcionesTypeOrm } from '../database/opciones-typeorm';
import { RecomendacionesModule } from './recomendaciones.module';

/**
 * Módulo de `npm run recomendaciones:generar`: solo la configuración, la base y
 * `RecomendacionesModule`. No importa `AppModule`, así que no corren las demás
 * tareas internas ni la semilla de root.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => opcionesTypeOrm(config),
    }),
    RecomendacionesModule,
  ],
})
export class GenerarRecomendacionesModule {}
