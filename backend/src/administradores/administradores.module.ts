import { Module } from '@nestjs/common';
import { CorreoModule } from '../correo/correo.module';
import { AdministradoresController } from './administradores.controller';
import { AdministradoresService } from './administradores.service';

@Module({
  imports: [CorreoModule],
  controllers: [AdministradoresController],
  providers: [AdministradoresService],
})
export class AdministradoresModule {}
