import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validarEntorno } from '../common/config/validar-entorno';
import { AlmacenamientoModule } from './almacenamiento.module';

/** Módulo de `imagenes:subir`: solo configuración y almacenamiento, sin base de datos ni correo. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    AlmacenamientoModule,
  ],
})
export class SubirImagenesModule {}
