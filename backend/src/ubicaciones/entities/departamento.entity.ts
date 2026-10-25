import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Departamentos de la DIVIPOLA del DANE (solo lectura; lo siembra la migración). */
@Entity('departamento')
export class Departamento {
  @PrimaryColumn({ type: 'char', length: 2 })
  codigo: string;

  @Column({ type: 'varchar', length: 100 })
  nombre: string;
}
