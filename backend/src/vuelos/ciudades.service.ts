import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { CiudadDto, ImagenGenericaDto } from './dto/ciudad.dto';
import { Ciudad } from './entities/ciudad.entity';

/** Orden alfabético en español (la intercalación de la base puede ser `C`). */
const COLACION = new Intl.Collator('es');

@Injectable()
export class CiudadesService {
  constructor(
    @InjectRepository(Ciudad) private readonly ciudades: Repository<Ciudad>,
    private readonly almacenamiento: AlmacenamientoService,
  ) {}

  /** URL de la imagen genérica, para la vista previa antes de elegir el destino. */
  imagenGenerica(): ImagenGenericaDto {
    return { imagenUrl: this.almacenamiento.urlImagenGenerica() };
  }

  /** Todas las ciudades, ordenadas por nombre y sin coordenadas, con su imagen predeterminada. */
  async listar(): Promise<CiudadDto[]> {
    const filas = await this.ciudades.find();
    return filas
      .map((c) => ({
        id: c.id,
        nombre: c.nombre,
        codigoPais: c.codigoPais,
        zonaHoraria: c.zonaHoraria,
        habilitadaInternacional: c.habilitadaInternacional,
        imagenUrl: this.almacenamiento.urlImagenCiudad(c.nombre),
      }))
      .sort((a, b) => COLACION.compare(a.nombre, b.nombre));
  }
}
