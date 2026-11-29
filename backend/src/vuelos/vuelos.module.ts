import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { CorreoModule } from '../correo/correo.module';
import { NoticiasModule } from '../noticias/noticias.module';
import { CiudadesController } from './ciudades.controller';
import { CiudadesService } from './ciudades.service';
import { DisponibilidadService } from './disponibilidad.service';
import { BusquedaVuelosService } from './busqueda-vuelos.service';
import { CancelacionVueloService } from './cancelacion-vuelo.service';
import { EdicionVueloService } from './edicion-vuelo.service';
import { Ciudad } from './entities/ciudad.entity';
import { FuerzaMayorService } from './fuerza-mayor.service';
import { ListaVuelosService } from './lista-vuelos.service';
import { ProgramacionService } from './programacion.service';
import { PromocionesAdminController } from './promociones-admin.controller';
import { RegistroBusquedasService } from './registro-busquedas.service';
import { SolucionFuerzaMayorController } from './solucion-fuerza-mayor.controller';
import { SolucionFuerzaMayorService } from './solucion-fuerza-mayor.service';
import { PromocionesService } from './promociones.service';
import { TareaReembolsoAutomaticoService } from './tarea-reembolso-automatico.service';
import { TareaRealizadoService } from './tarea-realizado.service';
import { VuelosAdminController } from './vuelos-admin.controller';
import { VuelosPublicoController } from './vuelos-publico.controller';
import { VuelosPublicoService } from './vuelos-publico.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ciudad]),
    AlmacenamientoModule,
    NoticiasModule,
    CorreoModule,
  ],
  controllers: [
    CiudadesController,
    VuelosAdminController,
    PromocionesAdminController,
    VuelosPublicoController,
    SolucionFuerzaMayorController,
  ],
  providers: [
    CiudadesService,
    DisponibilidadService,
    ProgramacionService,
    EdicionVueloService,
    CancelacionVueloService,
    FuerzaMayorService,
    SolucionFuerzaMayorService,
    PromocionesService,
    ListaVuelosService,
    TareaRealizadoService,
    TareaReembolsoAutomaticoService,
    VuelosPublicoService,
    BusquedaVuelosService,
    RegistroBusquedasService,
  ],
  exports: [CiudadesService, DisponibilidadService, BusquedaVuelosService],
})
export class VuelosModule {}
