import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 020: la fuerza mayor la elige el comprador (E6, E7). Una resolución
 * es automática cuando la crea el sistema (reembolso inmediato al cancelar sin
 * ventana o tarea de reembolso al vencer el plazo) y no el comprador.
 *
 * Las filas existentes quedan en `false`: no hay datos que migrar. «Pendiente
 * de solución» no se guarda, se deriva (plan §4.A). `resolucion_afectacion` ya
 * tiene RLS desde BaseDeVuelos: no hay tabla nueva. SQL fijo, sin datos del
 * usuario.
 */
export class ResolucionAutomatica1795000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE resolucion_afectacion ADD COLUMN automatica BOOLEAN NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE resolucion_afectacion DROP COLUMN automatica`,
    );
  }
}
