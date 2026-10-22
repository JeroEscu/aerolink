import { MigrationInterface, QueryRunner } from 'typeorm';

export class CuentasDeCliente1792340000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE usuario
        ADD COLUMN tipo_documento        VARCHAR(20)  NULL
            CHECK (tipo_documento IN ('CEDULA_CIUDADANIA','TARJETA_IDENTIDAD','PASAPORTE','OTRO')),
        ADD COLUMN dni                   VARCHAR(20)  NULL,
        ADD COLUMN nombres               VARCHAR(60)  NULL,
        ADD COLUMN apellidos             VARCHAR(60)  NULL,
        ADD COLUMN fecha_nacimiento      DATE         NULL,
        ADD COLUMN lugar_nacimiento      VARCHAR(100) NULL,
        ADD COLUMN direccion_facturacion VARCHAR(150) NULL,
        ADD COLUMN genero                VARCHAR(20)  NULL
            CHECK (genero IN ('FEMENINO','MASCULINO','NO_BINARIO','PREFIERO_NO_DECIRLO','OTRO')),
        ADD COLUMN genero_otro           VARCHAR(40)  NULL,
        ADD COLUMN imagen_perfil         VARCHAR(500) NULL,
        ADD CONSTRAINT ck_usuario_genero_otro
            CHECK ((genero = 'OTRO') = (genero_otro IS NOT NULL)),
        ADD CONSTRAINT ck_usuario_cliente_completo CHECK (tipo <> 'CLIENTE' OR (
            tipo_documento IS NOT NULL AND dni IS NOT NULL AND nombres IS NOT NULL
            AND apellidos IS NOT NULL AND fecha_nacimiento IS NOT NULL
            AND lugar_nacimiento IS NOT NULL AND direccion_facturacion IS NOT NULL
            AND genero IS NOT NULL AND fecha_aceptacion_datos IS NOT NULL))
    `);
    // El documento es único dentro de cada tipo de usuario.
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_usuario_documento ON usuario (tipo, tipo_documento, dni) WHERE dni IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE cliente (
        id_cliente        UUID PRIMARY KEY REFERENCES usuario(id_usuario) ON DELETE CASCADE,
        suscrito_noticias BOOLEAN NOT NULL DEFAULT FALSE
      )
    `);
    await queryRunner.query(`ALTER TABLE cliente ENABLE ROW LEVEL SECURITY`);

    await queryRunner.query(`
      CREATE TABLE recuperacion_contrasena (
        id_recuperacion  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        id_usuario       UUID        NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
        token_hash       CHAR(64)    NOT NULL UNIQUE,
        fecha_creacion   TIMESTAMPTZ NOT NULL DEFAULT now(),
        fecha_expiracion TIMESTAMPTZ NOT NULL,
        usado            BOOLEAN     NOT NULL DEFAULT FALSE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX ix_recuperacion_usuario_fecha ON recuperacion_contrasena (id_usuario, fecha_creacion)`,
    );
    await queryRunner.query(
      `ALTER TABLE recuperacion_contrasena ENABLE ROW LEVEL SECURITY`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE recuperacion_contrasena`);
    await queryRunner.query(`DROP TABLE cliente`);
    await queryRunner.query(`DROP INDEX uq_usuario_documento`);
    await queryRunner.query(`
      ALTER TABLE usuario
        DROP CONSTRAINT ck_usuario_cliente_completo,
        DROP CONSTRAINT ck_usuario_genero_otro,
        DROP COLUMN imagen_perfil,
        DROP COLUMN genero_otro,
        DROP COLUMN genero,
        DROP COLUMN direccion_facturacion,
        DROP COLUMN lugar_nacimiento,
        DROP COLUMN fecha_nacimiento,
        DROP COLUMN apellidos,
        DROP COLUMN nombres,
        DROP COLUMN dni,
        DROP COLUMN tipo_documento
    `);
  }
}
