import { MigrationInterface, QueryRunner } from 'typeorm';

export class CrearUsuario1792257291117 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE usuario (
        id_usuario             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tipo                   VARCHAR(15)  NOT NULL
                               CHECK (tipo IN ('ROOT','ADMINISTRADOR','CLIENTE')),
        usuario                VARCHAR(30)  NOT NULL,
        correo                 VARCHAR(254) NOT NULL,
        contrasena_hash        VARCHAR(255) NOT NULL,
        estado                 VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO'
                               CHECK (estado IN ('PENDIENTE_REGISTRO','ACTIVO','BLOQUEADO','DESACTIVADO')),
        intentos_fallidos      SMALLINT     NOT NULL DEFAULT 0
                               CHECK (intentos_fallidos >= 0),
        eliminado              BOOLEAN      NOT NULL DEFAULT FALSE,
        fecha_creacion         TIMESTAMPTZ  NOT NULL DEFAULT now(),
        fecha_aceptacion_datos TIMESTAMPTZ  NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_usuario_usuario ON usuario (lower(usuario))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_usuario_correo ON usuario (lower(correo))`,
    );
    // RF-34: solo puede existir un root.
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_usuario_root_unico ON usuario (tipo) WHERE tipo = 'ROOT'`,
    );
    // RLS activado; el backend se conecta como dueño de la tabla.
    await queryRunner.query(`ALTER TABLE usuario ENABLE ROW LEVEL SECURITY`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE usuario`);
  }
}
