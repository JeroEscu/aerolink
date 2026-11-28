import { Module } from '@nestjs/common';
import { CheckInModule } from '../check-in/check-in.module';
import { CorreoModule } from '../correo/correo.module';
import { VuelosModule } from '../vuelos/vuelos.module';
import { CarritoController } from './carrito.controller';
import { ComprasController } from './compras.controller';
import { ComprasService } from './compras.service';
import { PagoService } from './pago.service';
import { PagosController } from './pagos.controller';
import { CarritoService } from './carrito.service';
import { CancelacionCompraService } from './cancelacion-compra.service';
import { CancelacionReservaService } from './cancelacion-reserva.service';
import { HistorialController } from './historial.controller';
import { MisViajesService } from './mis-viajes.service';
import { ReservasController } from './reservas.controller';
import { ReservasService } from './reservas.service';
import { TareaVencimientoService } from './tarea-vencimiento.service';

@Module({
  imports: [VuelosModule, CorreoModule, CheckInModule],
  controllers: [
    ReservasController,
    CarritoController,
    PagosController,
    ComprasController,
    HistorialController,
  ],
  providers: [
    ReservasService,
    CarritoService,
    PagoService,
    ComprasService,
    MisViajesService,
    CancelacionReservaService,
    CancelacionCompraService,
    TareaVencimientoService,
  ],
})
export class ReservasModule {}
