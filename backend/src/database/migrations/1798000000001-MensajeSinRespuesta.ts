import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 024 (MS7): «Marcar como respondido». La marca es una fila de respuesta
 * sin texto (`contenido` nulo) que guarda la huella: quién (`id_administrador`) y
 * cuándo (`fecha_hora`). Comparte con la respuesta el índice único
 * `uq_mensaje_respuesta`, así que «gana el primero» (MS3) no cambia.
 *
 * `ck_mensaje_contenido` no cambia: con `contenido` nulo su CHECK da nulo y pasa.
 * `ck_mensaje_marca` limita el nulo a una respuesta que nunca se marca como vista
 * (la marca no cuenta en la burbuja, MS6). Un mensaje del cliente sigue exigiendo texto.
 *
 * El `down` devuelve los mensajes marcados a PENDIENTE, borra las marcas y restaura
 * NOT NULL. SQL fijo, sin datos del usuario.
 */
export class MensajeSinRespuesta1798000000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE mensaje ALTER COLUMN contenido DROP NOT NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE mensaje ADD CONSTRAINT ck_mensaje_marca CHECK (
        contenido IS NOT NULL
        OR (id_mensaje_original IS NOT NULL AND fecha_vista IS NULL))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE mensaje o SET estado = 'PENDIENTE'
      FROM mensaje r
      WHERE r.id_mensaje_original = o.id_mensaje AND r.contenido IS NULL
    `);
    await queryRunner.query(`DELETE FROM mensaje WHERE contenido IS NULL`);
    await queryRunner.query(
      `ALTER TABLE mensaje DROP CONSTRAINT ck_mensaje_marca`,
    );
    await queryRunner.query(
      `ALTER TABLE mensaje ALTER COLUMN contenido SET NOT NULL`,
    );
  }
}
