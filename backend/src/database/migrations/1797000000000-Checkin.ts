import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 022 (DB1): tabla `checkin`, una fila por tiquete. `silla` y `tiquete`
 * no cambian (DB2). Las filas nunca se borran: se anulan (CK10, CK11).
 *
 * RLS activado sin políticas (BD-3): solo el backend, con el rol dueño de las
 * tablas, la usa. SQL fijo, sin datos del usuario.
 */
export class Checkin1797000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE checkin (
        id_checkin       UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        id_tiquete       UUID         NOT NULL UNIQUE REFERENCES tiquete(id_tiquete),
        id_cliente       UUID         NULL REFERENCES cliente(id_cliente),
        fecha_hora       TIMESTAMPTZ  NOT NULL DEFAULT now(),
        modalidad        VARCHAR(13)  NOT NULL,
        estado           VARCHAR(10)  NOT NULL DEFAULT 'CONFIRMADO',
        fecha_anulacion  TIMESTAMPTZ  NULL,
        codigo_qr        VARCHAR(64)  NOT NULL UNIQUE,
        correo_pasabordo VARCHAR(254) NOT NULL,
        CONSTRAINT ck_checkin_modalidad CHECK (modalidad IN ('RAPIDO', 'IDENTIFICADO')),
        CONSTRAINT ck_checkin_estado    CHECK (estado IN ('CONFIRMADO', 'ANULADO')),
        CONSTRAINT ck_checkin_anulacion CHECK ((estado = 'ANULADO') = (fecha_anulacion IS NOT NULL)),
        CONSTRAINT ck_checkin_cliente   CHECK ((modalidad = 'IDENTIFICADO') = (id_cliente IS NOT NULL))
      )
    `);
    await queryRunner.query(`ALTER TABLE checkin ENABLE ROW LEVEL SECURITY`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE checkin`);
  }
}
