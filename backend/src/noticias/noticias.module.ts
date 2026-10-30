import { Module } from '@nestjs/common';
import { CorreoModule } from '../correo/correo.module';
import { NoticiasService } from './noticias.service';

@Module({
  imports: [CorreoModule],
  providers: [NoticiasService],
  exports: [NoticiasService],
})
export class NoticiasModule {}
