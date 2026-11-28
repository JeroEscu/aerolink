import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 024 (DB4): tabla `mensaje`. Una fila por mensaje del cliente y una por
 * cada respuesta de un administrador (apunta al original con `id_mensaje_original`).
 * Las filas no se editan ni se borran desde la aplicación (MS4).
 *
 * `id_administrador` apunta a `usuario` (no existe una tabla `administrador`); como
 * el administrador se elimina con borrado lógico, su nombre se conserva (MS5).
 * El índice único parcial es la segunda barrera de «gana el primero» (MS3).
 *
 * RLS activado sin políticas (BD-3): solo el backend, con el rol dueño de las
 * tablas, la usa. SQL fijo, sin datos del usuario.
 */
export class Mensajeria1798000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE mensaje (
        id_mensaje          UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        id_cliente          UUID          NOT NULL REFERENCES cliente(id_cliente),
        id_administrador    UUID          NULL REFERENCES usuario(id_usuario),
        id_mensaje_original UUID          NULL REFERENCES mensaje(id_mensaje),
        contenido           VARCHAR(1000) NOT NULL,
        fecha_hora          TIMESTAMPTZ   NOT NULL DEFAULT now(),
        estado              VARCHAR(10)   NOT NULL,
        fecha_vista         TIMESTAMPTZ   NULL,
        CONSTRAINT ck_mensaje_estado    CHECK (estado IN ('PENDIENTE', 'RESPONDIDO')),
        CONSTRAINT ck_mensaje_contenido CHECK (char_length(btrim(contenido)) BETWEEN 1 AND 1000),
        CONSTRAINT ck_mensaje_forma CHECK (
          (id_mensaje_original IS NULL AND id_administrador IS NULL AND fecha_vista IS NULL)
          OR (id_mensaje_original IS NOT NULL AND id_administrador IS NOT NULL AND estado = 'RESPONDIDO'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_mensaje_respuesta ON mensaje (id_mensaje_original) WHERE id_mensaje_original IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX ix_mensaje_cliente ON mensaje (id_cliente, fecha_hora)`,
    );
    await queryRunner.query(
      `CREATE INDEX ix_mensaje_pendiente ON mensaje (fecha_hora) WHERE estado = 'PENDIENTE'`,
    );
    await queryRunner.query(`ALTER TABLE mensaje ENABLE ROW LEVEL SECURITY`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE mensaje`);
  }
}
