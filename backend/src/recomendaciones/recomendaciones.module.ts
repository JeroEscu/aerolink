import { Module } from '@nestjs/common';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { CorreoModule } from '../correo/correo.module';
import { RecomendacionesController } from './recomendaciones.controller';
import { RecomendacionesService } from './recomendaciones.service';
import { TareaRecomendacionesService } from './tarea-recomendaciones.service';

@Module({
  imports: [AlmacenamientoModule, CorreoModule],
  controllers: [RecomendacionesController],
  providers: [RecomendacionesService, TareaRecomendacionesService],
  exports: [RecomendacionesService, TareaRecomendacionesService],
})
export class RecomendacionesModule {}
