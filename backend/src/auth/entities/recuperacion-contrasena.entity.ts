import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Enlace de recuperación de contraseña. Solo se guarda el SHA-256 del token
 * ; el token en claro viaja únicamente en el correo. Un enlace nuevo
 * marca los anteriores como usados.
 */
@Entity('recuperacion_contrasena')
export class RecuperacionContrasena {
  @PrimaryGeneratedColumn('uuid', { name: 'id_recuperacion' })
  idRecuperacion: string;

  @Column({ name: 'id_usuario', type: 'uuid' })
  idUsuario: string;

  @Column({ name: 'token_hash', type: 'char', length: 64, unique: true })
  tokenHash: string;

  @Column({
    name: 'fecha_creacion',
    type: 'timestamptz',
    default: () => 'now()',
  })
  fechaCreacion: Date;

  @Column({ name: 'fecha_expiracion', type: 'timestamptz' })
  fechaExpiracion: Date;

  @Column({ type: 'boolean', default: false })
  usado: boolean;
}
