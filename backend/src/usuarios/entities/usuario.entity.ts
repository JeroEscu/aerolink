import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';
import { Genero } from '../../common/enums/genero.enum';
import { TipoDocumento } from '../../common/enums/tipo-documento.enum';
import { TipoUsuario } from '../../common/enums/tipo-usuario.enum';

/**
 * Tabla `usuario`: root, administradores y clientes en una sola tabla.
 * Nunca se devuelve tal cual por la API.
 */
@Entity('usuario')
export class Usuario {
  @PrimaryGeneratedColumn('uuid', { name: 'id_usuario' })
  idUsuario: string;

  @Column({ type: 'varchar', length: 15 })
  tipo: TipoUsuario;

  @Column({ type: 'varchar', length: 30 })
  usuario: string;

  @Column({ type: 'varchar', length: 254 })
  correo: string;

  @Column({
    name: 'contrasena_hash',
    type: 'varchar',
    length: 255,
    select: false,
  })
  contrasenaHash: string;

  @Column({ type: 'varchar', length: 20, default: EstadoUsuario.ACTIVO })
  estado: EstadoUsuario;

  @Column({ name: 'intentos_fallidos', type: 'smallint', default: 0 })
  intentosFallidos: number;

  @Column({ type: 'boolean', default: false })
  eliminado: boolean;

  @Column({
    name: 'fecha_creacion',
    type: 'timestamptz',
    default: () => 'now()',
  })
  fechaCreacion: Date;

  @Column({
    name: 'fecha_aceptacion_datos',
    type: 'timestamptz',
    nullable: true,
  })
  fechaAceptacionDatos: Date | null;

  // Datos personales: obligatorios en clientes (CHECK en la base), compartidos con el administrador.
  @Column({
    name: 'tipo_documento',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  tipoDocumento: TipoDocumento | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  dni: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  nombres: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  apellidos: string | null;

  /** DATE: viaja como AAAA-MM-DD, sin zona horaria. */
  @Column({ name: 'fecha_nacimiento', type: 'date', nullable: true })
  fechaNacimiento: string | null;

  /** Lugar de nacimiento: país ISO alfa-2; departamento (2) y municipio (5) DIVIPOLA solo si es CO. */
  @Column({
    name: 'codigo_pais_nacimiento',
    type: 'char',
    length: 2,
    nullable: true,
  })
  codigoPaisNacimiento: string | null;

  @Column({
    name: 'codigo_departamento_nacimiento',
    type: 'char',
    length: 2,
    nullable: true,
  })
  codigoDepartamentoNacimiento: string | null;

  @Column({
    name: 'codigo_municipio_nacimiento',
    type: 'char',
    length: 5,
    nullable: true,
  })
  codigoMunicipioNacimiento: string | null;

  @Column({
    name: 'direccion_facturacion',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  direccionFacturacion: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  genero: Genero | null;

  @Column({ name: 'genero_otro', type: 'varchar', length: 40, nullable: true })
  generoOtro: string | null;

  @Column({
    name: 'imagen_perfil',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  imagenPerfil: string | null;
}
