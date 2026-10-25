import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Municipios de la DIVIPOLA del DANE (solo lectura; lo siembra la migración). */
@Entity('municipio')
export class Municipio {
  @PrimaryColumn({ type: 'char', length: 5 })
  codigo: string;

  @Column({ name: 'codigo_departamento', type: 'char', length: 2 })
  codigoDepartamento: string;

  @Column({ type: 'varchar', length: 100 })
  nombre: string;
}
