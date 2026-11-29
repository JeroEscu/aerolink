import { Module } from '@nestjs/common';
import { VuelosModule } from '../vuelos/vuelos.module';
import { ChatbotController } from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { INTERPRETADOR } from './dominio/interpretador';
import { InterpretadorPorReglas } from './dominio/temas';

@Module({
  imports: [VuelosModule],
  controllers: [ChatbotController],
  providers: [
    ChatbotService,
    // Cambiar de reglas a otro intérprete (CB1) es cambiar esta línea.
    { provide: INTERPRETADOR, useClass: InterpretadorPorReglas },
  ],
})
export class ChatbotModule {}
