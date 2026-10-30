import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { NoticiasModule } from '../noticias/noticias.module';
import { CiudadesController } from './ciudades.controller';
import { CiudadesService } from './ciudades.service';
import { DisponibilidadService } from './disponibilidad.service';
import { Ciudad } from './entities/ciudad.entity';
import { ListaVuelosService } from './lista-vuelos.service';
import { ProgramacionService } from './programacion.service';
import { TareaRealizadoService } from './tarea-realizado.service';
import { VuelosAdminController } from './vuelos-admin.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ciudad]),
    AlmacenamientoModule,
    NoticiasModule,
  ],
  controllers: [CiudadesController, VuelosAdminController],
  providers: [
    CiudadesService,
    DisponibilidadService,
    ProgramacionService,
    ListaVuelosService,
    TareaRealizadoService,
  ],
  exports: [CiudadesService, DisponibilidadService],
})
export class VuelosModule {}
