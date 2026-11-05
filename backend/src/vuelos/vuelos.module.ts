import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { NoticiasModule } from '../noticias/noticias.module';
import { CiudadesController } from './ciudades.controller';
import { CiudadesService } from './ciudades.service';
import { DisponibilidadService } from './disponibilidad.service';
import { CancelacionVueloService } from './cancelacion-vuelo.service';
import { EdicionVueloService } from './edicion-vuelo.service';
import { Ciudad } from './entities/ciudad.entity';
import { ListaVuelosService } from './lista-vuelos.service';
import { ProgramacionService } from './programacion.service';
import { TareaRealizadoService } from './tarea-realizado.service';
import { VuelosAdminController } from './vuelos-admin.controller';
import { VuelosPublicoController } from './vuelos-publico.controller';
import { VuelosPublicoService } from './vuelos-publico.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ciudad]),
    AlmacenamientoModule,
    NoticiasModule,
  ],
  controllers: [
    CiudadesController,
    VuelosAdminController,
    VuelosPublicoController,
  ],
  providers: [
    CiudadesService,
    DisponibilidadService,
    ProgramacionService,
    EdicionVueloService,
    CancelacionVueloService,
    ListaVuelosService,
    TareaRealizadoService,
    VuelosPublicoService,
  ],
  exports: [CiudadesService, DisponibilidadService],
})
export class VuelosModule {}
