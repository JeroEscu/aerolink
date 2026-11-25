import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 021 (E2): el vuelo ya no tiene puerta de embarque. Se borra la
 * columna `puerta_embarque` y su CHECK. No hay tabla nueva: no cambia el RLS.
 *
 * `down` devuelve la columna y el CHECK, pero vacía: los valores borrados no se
 * recuperan. SQL fijo, sin datos del usuario.
 */
export class SinPuertaDeEmbarque1796000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE vuelo DROP CONSTRAINT ck_vuelo_puerta`,
    );
    await queryRunner.query(`ALTER TABLE vuelo DROP COLUMN puerta_embarque`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE vuelo ADD COLUMN puerta_embarque VARCHAR(10) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE vuelo ADD CONSTRAINT ck_vuelo_puerta CHECK (puerta_embarque ~ '^[A-Za-z0-9]{1,10}$')`,
    );
  }
}
