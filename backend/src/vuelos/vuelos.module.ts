import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CiudadesController } from './ciudades.controller';
import { CiudadesService } from './ciudades.service';
import { DisponibilidadService } from './disponibilidad.service';
import { Ciudad } from './entities/ciudad.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Ciudad])],
  controllers: [CiudadesController],
  providers: [CiudadesService, DisponibilidadService],
  exports: [CiudadesService, DisponibilidadService],
})
export class VuelosModule {}
