import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlmacenamientoModule } from '../almacenamiento/almacenamiento.module';
import { Cliente } from './entities/cliente.entity';
import { Usuario } from './entities/usuario.entity';
import { PerfilController } from './perfil.controller';
import { PerfilService } from './perfil.service';
import { SemillaRootService } from './semilla-root.service';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [TypeOrmModule.forFeature([Usuario, Cliente]), AlmacenamientoModule],
  controllers: [UsuariosController, PerfilController],
  providers: [SemillaRootService, UsuariosService, PerfilService],
  exports: [TypeOrmModule, SemillaRootService, UsuariosService],
})
export class UsuariosModule {}
