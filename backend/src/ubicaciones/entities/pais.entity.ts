import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Catálogo ISO 3166-1 alfa-2 (solo lectura; lo siembra la migración). */
@Entity('pais')
export class Pais {
  @PrimaryColumn({ type: 'char', length: 2 })
  codigo: string;

  @Column({ type: 'varchar', length: 100 })
  nombre: string;
}
