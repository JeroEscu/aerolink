import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CorreoModule } from '../correo/correo.module';
import { VuelosModule } from '../vuelos/vuelos.module';
import { CheckInController } from './check-in.controller';
import { CheckInService } from './check-in.service';
import { CorreosCheckinService } from './correos-check-in';
import { IntentosCheckinService } from './intentos-check-in.service';
import { PasabordoService } from './pasabordo.service';
import { SillasService } from './sillas.service';
import { TokenCheckinService } from './token-check-in.service';

/** Check-in y silla (HU-23, HU-24). `AuthModule` aporta el `JwtService` del token de check-in. */
@Module({
  imports: [AuthModule, CorreoModule, VuelosModule],
  controllers: [CheckInController],
  providers: [
    CheckInService,
    SillasService,
    TokenCheckinService,
    IntentosCheckinService,
    PasabordoService,
    CorreosCheckinService,
  ],
  exports: [CheckInService, PasabordoService],
})
export class CheckInModule {}
