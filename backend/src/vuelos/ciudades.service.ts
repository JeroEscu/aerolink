import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CiudadDto } from './dto/ciudad.dto';
import { Ciudad } from './entities/ciudad.entity';

/** Orden alfabético en español (la intercalación de la base puede ser `C`). */
const COLACION = new Intl.Collator('es');

@Injectable()
export class CiudadesService {
  constructor(
    @InjectRepository(Ciudad) private readonly ciudades: Repository<Ciudad>,
  ) {}

  /** Todas las ciudades, ordenadas por nombre y sin coordenadas. */
  async listar(): Promise<CiudadDto[]> {
    const filas = await this.ciudades.find();
    return filas
      .map((c) => ({
        id: c.id,
        nombre: c.nombre,
        codigoPais: c.codigoPais,
        zonaHoraria: c.zonaHoraria,
        habilitadaInternacional: c.habilitadaInternacional,
      }))
      .sort((a, b) => COLACION.compare(a.nombre, b.nombre));
  }
}
