import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  StreamableFile,
} from '@nestjs/common';
import type { Request } from 'express';
import { IdentidadOpcional } from '../auth/decoradores/identidad-opcional.decorator';
import { Publico } from '../auth/decoradores/publico.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_RESERVA_NO_ENCONTRADA } from '../reservas/mis-viajes.service';
import {
  CheckInService,
  MENSAJE_PASABORDO_NO_ENCONTRADO,
  PasabordoDescargable,
} from './check-in.service';
import { BuscarReservaDto } from './dto/buscar-reserva.dto';
import { CambiarSillaDto, CambioSillaDto } from './dto/cambiar-silla.dto';
import { MapaSillasDto } from './dto/mapa-sillas.dto';
import { IniciarCheckinDto } from './dto/iniciar-check-in.dto';
import {
  AvanceCheckinDto,
  ResumenCheckinDto,
} from './dto/resumen-check-in.dto';
import { MENSAJE_VIAJERO_NO_ENCONTRADO, SillasService } from './sillas.service';

/** Cabecera con el token de check-in; nunca `Authorization`, para no chocar con la sesión (plan §4.1). */
export const CABECERA_TOKEN_CHECKIN = 'x-checkin-token';

/** Un id que no es UUID no es de ninguna compra: 404 en español. */
export const IdCompraCheckin = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    ),
});

/** Un id que no es UUID no es de ningún pasabordo: 404 en español. */
export const IdTiqueteCheckin = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_PASABORDO_NO_ENCONTRADO,
    ),
});

/** Un id que no es UUID no es de ningún viajero del check-in: 404 en español. */
export const IdViajeroCheckin = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_VIAJERO_NO_ENCONTRADO,
    ),
});

/** El PDF como descarga (`Content-Disposition: attachment`). */
export function comoDescarga(p: PasabordoDescargable): StreamableFile {
  return new StreamableFile(p.pdf, {
    type: 'application/pdf',
    disposition: `attachment; filename="${p.nombre}"`,
    length: p.pdf.length,
  });
}

/**
 * Check-in (HU-23). Las rutas de check-in son públicas: el rápido no tiene
 * sesión y el identificado la manda además del token (`@IdentidadOpcional`).
 */
@Controller()
export class CheckInController {
  constructor(
    private readonly checkIn: CheckInService,
    private readonly sillas: SillasService,
  ) {}

  /** Check-in rápido: código de reserva y documento de un viajero (CK3). */
  @Post('check-in/rapido')
  @Publico()
  @IdentidadOpcional()
  @HttpCode(200)
  buscar(
    @Body() dto: BuscarReservaDto,
    @Req() peticion: Request,
  ): Promise<ResumenCheckinDto> {
    return this.checkIn.buscarRapido(peticion.ip ?? 'desconocida', dto);
  }

  /** Check-in identificado: una compra del cliente (K7). */
  @Get('compras/:id/check-in')
  @Roles(TipoUsuario.CLIENTE)
  abrir(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdCompraCheckin) id: string,
  ): Promise<ResumenCheckinDto> {
    return this.checkIn.abrirIdentificado(usuario.id, id);
  }

  /** Paso 1: verifica los bloques y asigna las sillas. */
  @Post('check-in/iniciar')
  @Publico()
  @IdentidadOpcional()
  @HttpCode(200)
  iniciar(
    @Headers(CABECERA_TOKEN_CHECKIN) token: string | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado | undefined,
    @Body() dto: IniciarCheckinDto,
    @Req() peticion: Request,
  ): Promise<AvanceCheckinDto> {
    return this.checkIn.iniciar(
      peticion.ip ?? 'desconocida',
      token,
      usuario,
      dto,
    );
  }

  /** Paso 2: crea los `CHECKIN` de los tiquetes del token. */
  @Post('check-in/confirmar')
  @Publico()
  @IdentidadOpcional()
  @HttpCode(200)
  confirmar(
    @Headers(CABECERA_TOKEN_CHECKIN) token: string | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado | undefined,
  ): Promise<AvanceCheckinDto> {
    return this.checkIn.confirmar(token, usuario);
  }

  /** Mapa de la cabina de un tiquete del token, para cambiar su silla (HU-24, SL3, SL5). */
  @Get('check-in/tiquetes/:idTiquete/mapa')
  @Publico()
  @IdentidadOpcional()
  mapa(
    @Headers(CABECERA_TOKEN_CHECKIN) token: string | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado | undefined,
    @Param('idTiquete', IdViajeroCheckin) idTiquete: string,
  ): Promise<MapaSillasDto> {
    return this.sillas.mapa(token, usuario, idTiquete);
  }

  /** Cambio de silla único entre «Iniciar» y «Confirmar» (SL1). */
  @Put('check-in/tiquetes/:idTiquete/silla')
  @Publico()
  @IdentidadOpcional()
  @HttpCode(200)
  cambiarSilla(
    @Headers(CABECERA_TOKEN_CHECKIN) token: string | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado | undefined,
    @Param('idTiquete', IdViajeroCheckin) idTiquete: string,
    @Body() dto: CambiarSillaDto,
  ): Promise<CambioSillaDto> {
    return this.sillas.cambiar(token, usuario, idTiquete, dto.silla);
  }

  /** Descarga del pasabordo con el token de la reserva (clarificación 2). */
  @Get('check-in/tiquetes/:idTiquete/pasabordo')
  @Publico()
  @IdentidadOpcional()
  async descargar(
    @Headers(CABECERA_TOKEN_CHECKIN) token: string | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado | undefined,
    @Param('idTiquete', IdTiqueteCheckin) idTiquete: string,
  ): Promise<StreamableFile> {
    return comoDescarga(
      await this.checkIn.descargarConToken(token, usuario, idTiquete),
    );
  }
}
