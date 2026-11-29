import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IdentidadOpcional } from '../auth/decoradores/identidad-opcional.decorator';
import { Publico } from '../auth/decoradores/publico.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { ChatbotService } from './chatbot.service';
import { CHATBOT_MENSAJES_POR_MINUTO } from './constantes-chatbot';
import { MensajeChatbotDto } from './dto/mensaje-chatbot.dto';
import { RespuestaChatbotDto } from './dto/respuesta-chatbot.dto';

/**
 * Chatbot por reglas (CU-29, HU-26). Público: sin sesión o con cualquier
 * token, y nunca responde 401 ni 403. Solo un cliente identificado recibe la
 * variante del cliente; cualquier otro rol recibe la del visitante. El límite
 * es de 20 peticiones por minuto por IP (DB6, SEG-10).
 */
@Controller('chatbot')
@Publico()
export class ChatbotController {
  constructor(private readonly servicio: ChatbotService) {}

  @Post('mensajes')
  @HttpCode(200)
  @IdentidadOpcional()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: CHATBOT_MENSAJES_POR_MINUTO, ttl: 60000 } })
  responder(
    @Body() dto: MensajeChatbotDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<RespuestaChatbotDto> {
    return this.servicio.responder(dto, usuario?.tipo === TipoUsuario.CLIENTE);
  }
}
