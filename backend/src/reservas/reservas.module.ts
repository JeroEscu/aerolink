import { Module } from '@nestjs/common';
import { CorreoModule } from '../correo/correo.module';
import { VuelosModule } from '../vuelos/vuelos.module';
import { CancelacionReservaService } from './cancelacion-reserva.service';
import { MisViajesService } from './mis-viajes.service';
import { ReservasController } from './reservas.controller';
import { ReservasService } from './reservas.service';
import { TareaVencimientoService } from './tarea-vencimiento.service';

@Module({
  imports: [VuelosModule, CorreoModule],
  controllers: [ReservasController],
  providers: [
    ReservasService,
    MisViajesService,
    CancelacionReservaService,
    TareaVencimientoService,
  ],
})
export class ReservasModule {}
