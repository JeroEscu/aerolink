import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 026 (DB5, RV6, RV14): recomendaciones de vuelos.
 *
 * - `usuario.fecha_ultima_actividad`: NOT NULL con DEFAULT now(); los usuarios
 *   existentes quedan con la hora de la migración y los nuevos con la de su
 *   creación (P5a), así nadie recibe un correo por tener la columna vacía.
 * - `cliente.fecha_calculo_recomendacion`: última vez que se calculó (RV14).
 * - `recomendacion` y `recomendacion_vuelo` (con `puntaje`). `fecha_notificacion`
 *   es la fecha del correo (D1) y el CHECK la mantiene coherente con el booleano.
 *
 * RLS activado sin políticas en las tablas nuevas (BD-3). SQL fijo, sin datos
 * del usuario.
 */
export class Recomendaciones1799000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE usuario ADD COLUMN fecha_ultima_actividad TIMESTAMPTZ NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE cliente ADD COLUMN fecha_calculo_recomendacion TIMESTAMPTZ NULL`,
    );
    await queryRunner.query(`
      CREATE TABLE recomendacion (
        id_recomendacion      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        id_cliente            UUID        NOT NULL REFERENCES cliente(id_cliente) ON DELETE CASCADE,
        fecha_generacion      TIMESTAMPTZ NOT NULL DEFAULT now(),
        vista                 BOOLEAN     NOT NULL DEFAULT FALSE,
        notificada_por_correo BOOLEAN     NOT NULL DEFAULT FALSE,
        fecha_notificacion    TIMESTAMPTZ NULL,
        CONSTRAINT ck_recomendacion_notificacion
          CHECK (notificada_por_correo = (fecha_notificacion IS NOT NULL))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX ix_recomendacion_cliente ON recomendacion (id_cliente, fecha_generacion DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX ix_recomendacion_correo ON recomendacion (id_cliente, fecha_notificacion DESC) WHERE notificada_por_correo`,
    );
    await queryRunner.query(`
      CREATE TABLE recomendacion_vuelo (
        id_recomendacion UUID    NOT NULL REFERENCES recomendacion(id_recomendacion) ON DELETE CASCADE,
        codigo_vuelo     INTEGER NOT NULL REFERENCES vuelo(codigo_vuelo),
        puntaje          INTEGER NOT NULL CHECK (puntaje > 0),
        PRIMARY KEY (id_recomendacion, codigo_vuelo)
      )
    `);
    await queryRunner.query(
      `ALTER TABLE recomendacion ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE recomendacion_vuelo ENABLE ROW LEVEL SECURITY`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE recomendacion_vuelo`);
    await queryRunner.query(`DROP TABLE recomendacion`);
    await queryRunner.query(
      `ALTER TABLE cliente DROP COLUMN fecha_calculo_recomendacion`,
    );
    await queryRunner.query(
      `ALTER TABLE usuario DROP COLUMN fecha_ultima_actividad`,
    );
  }
}
