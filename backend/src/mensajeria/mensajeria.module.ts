import { Module } from '@nestjs/common';
import { CorreoModule } from '../correo/correo.module';
import { MensajesAdminController } from './mensajes-admin.controller';
import { MensajesAdminService } from './mensajes-admin.service';
import { MensajesClienteController } from './mensajes-cliente.controller';
import { MensajesClienteService } from './mensajes-cliente.service';

@Module({
  imports: [CorreoModule],
  controllers: [MensajesClienteController, MensajesAdminController],
  providers: [MensajesClienteService, MensajesAdminService],
})
export class MensajeriaModule {}
