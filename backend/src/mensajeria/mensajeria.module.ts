import { Module } from '@nestjs/common';
import { MensajesClienteController } from './mensajes-cliente.controller';
import { MensajesClienteService } from './mensajes-cliente.service';

@Module({
  controllers: [MensajesClienteController],
  providers: [MensajesClienteService],
})
export class MensajeriaModule {}
