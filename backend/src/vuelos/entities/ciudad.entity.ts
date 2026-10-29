import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Catálogo de ciudades de vuelo (solo lectura; lo siembra la migración). */
@Entity('ciudad')
export class Ciudad {
  @PrimaryGeneratedColumn('uuid', { name: 'id_ciudad' })
  id: string;

  @Column({ type: 'varchar', length: 60 })
  nombre: string;

  @Column({ name: 'codigo_pais', type: 'char', length: 2 })
  codigoPais: string;

  @Column({ type: 'double precision' })
  latitud: number;

  @Column({ type: 'double precision' })
  longitud: number;

  @Column({ name: 'zona_horaria', type: 'varchar', length: 64 })
  zonaHoraria: string;

  @Column({ name: 'habilitada_internacional', type: 'boolean' })
  habilitadaInternacional: boolean;
}
