import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Tabla `cliente`: lo propio del cliente; sus datos personales viven en `usuario`. */
@Entity('cliente')
export class Cliente {
  @PrimaryColumn('uuid', { name: 'id_cliente' })
  idCliente: string;

  @Column({ name: 'suscrito_noticias', type: 'boolean', default: false })
  suscritoNoticias: boolean;
}
