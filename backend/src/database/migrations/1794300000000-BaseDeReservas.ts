import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 015: lleva las tablas provisionales de reservas y finanzas (T1,
 * migración BaseDeVuelos) al modelo definitivo (B1 a B7, N5, W1, X10) y crea
 * `carrito`.
 *
 * X8: antes de cambiar el esquema vacía las seis tablas provisionales, dentro
 * de la misma migración (una sola transacción). El vaciado va sin
 * `RESTART IDENTITY`: `seq_codigo_reserva` es propiedad de
 * `reserva.codigo_reserva` y no se reinicia (clarificación 6).
 *
 * `down` vacía las siete tablas y restaura exactamente el esquema de
 * BaseDeVuelos (clarificación 7). Todo es SQL fijo, sin datos del usuario.
 */
export class BaseDeReservas1794300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);

    // 1. Vaciado (X8). Ninguna otra tabla las referencia.
    await q(`
      TRUNCATE resolucion_afectacion, movimiento_financiero, tiquete, reserva,
               viajero, tarjeta_simulada
    `);

    // 2. carrito (B6): uno por cliente.
    await q(`
      CREATE TABLE carrito (
        id_carrito UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        id_cliente UUID NOT NULL UNIQUE REFERENCES cliente(id_cliente) ON DELETE CASCADE
      )
    `);
    await q(`ALTER TABLE carrito ENABLE ROW LEVEL SECURITY`);

    // 3. reserva.
    await q(`ALTER TABLE reserva ALTER COLUMN codigo_reserva DROP NOT NULL`);
    await q(`
      ALTER TABLE reserva
        ADD COLUMN fecha_pago         TIMESTAMPTZ NULL,
        ADD COLUMN fecha_cancelacion  TIMESTAMPTZ NULL,
        ADD COLUMN clase              VARCHAR(9)  NULL,
        ADD COLUMN cantidad_pasajeros SMALLINT    NULL
    `);
    await q(`
      ALTER TABLE reserva
        ADD CONSTRAINT ck_reserva_clase CHECK (clase IN ('PRIMERA', 'ECONOMICA')),
        ADD CONSTRAINT ck_reserva_cantidad CHECK (cantidad_pasajeros BETWEEN 1 AND 5),
        ADD CONSTRAINT fk_reserva_carrito FOREIGN KEY (id_carrito)
          REFERENCES carrito(id_carrito) ON DELETE CASCADE
    `);
    await q(`ALTER TABLE reserva DROP CONSTRAINT ck_reserva_vencimiento`);
    await q(`
      ALTER TABLE reserva
        ADD CONSTRAINT ck_reserva_vencimiento CHECK (
          estado NOT IN ('RESERVADA', 'VENCIDA') OR fecha_vencimiento IS NOT NULL),
        ADD CONSTRAINT ck_reserva_item CHECK (
          (estado = 'EN_CARRITO') = (id_carrito IS NOT NULL)
          AND (estado = 'EN_CARRITO') = (clase IS NOT NULL)
          AND (estado = 'EN_CARRITO') = (cantidad_pasajeros IS NOT NULL)
          AND (estado = 'EN_CARRITO') = (codigo_reserva IS NULL)
          AND (estado <> 'EN_CARRITO' OR fecha_vencimiento IS NULL)),
        ADD CONSTRAINT ck_reserva_pago CHECK (
          estado <> 'PAGADA' OR fecha_pago IS NOT NULL),
        ADD CONSTRAINT ck_reserva_cancelacion CHECK (
          estado <> 'CANCELADA' OR fecha_cancelacion IS NOT NULL)
    `);
    await q(`DROP INDEX ix_reserva_vuelo_estado`);
    await q(`DROP INDEX ix_reserva_cliente`);
    await q(
      `CREATE INDEX ix_reserva_cliente_estado ON reserva (id_cliente, estado)`,
    );
    await q(`
      CREATE INDEX ix_reserva_vuelo_estado_vencimiento
        ON reserva (codigo_vuelo, estado, fecha_vencimiento)
    `);
    await q(`
      CREATE UNIQUE INDEX uq_reserva_item_vuelo
        ON reserva (id_carrito, codigo_vuelo) WHERE estado = 'EN_CARRITO'
    `);
    await q(`CREATE INDEX ix_reserva_carrito ON reserva (id_carrito)`);

    // 4. tiquete: sin DEFAULT para que ningún INSERT lo omita.
    await q(`
      ALTER TABLE tiquete
        ADD COLUMN porcentaje_descuento SMALLINT NOT NULL,
        ADD CONSTRAINT ck_tiquete_porcentaje CHECK (porcentaje_descuento BETWEEN 0 AND 90)
    `);

    // 5. viajero (B2: sin claves únicas en documento ni en id_cliente).
    await q(`ALTER TABLE viajero DROP CONSTRAINT viajero_documento_key`);
    await q(`ALTER TABLE viajero DROP CONSTRAINT viajero_id_cliente_key`);
    await q(`
      ALTER TABLE viajero
        ADD COLUMN tipo_documento VARCHAR(20) NOT NULL,
        ADD COLUMN genero_otro    VARCHAR(40) NULL,
        ALTER COLUMN genero            TYPE VARCHAR(20),
        ALTER COLUMN documento         TYPE VARCHAR(20),
        ALTER COLUMN telefono          TYPE VARCHAR(16),
        ALTER COLUMN telefono_contacto TYPE VARCHAR(16)
    `);
    await q(`
      ALTER TABLE viajero
        ADD CONSTRAINT ck_viajero_tipo_documento CHECK (
          tipo_documento IN ('CEDULA_CIUDADANIA', 'TARJETA_IDENTIDAD', 'PASAPORTE', 'OTRO')),
        ADD CONSTRAINT ck_viajero_genero CHECK (
          genero IN ('FEMENINO', 'MASCULINO', 'NO_BINARIO', 'OTRO', 'PREFIERO_NO_DECIRLO')),
        ADD CONSTRAINT ck_viajero_genero_otro CHECK (
          (genero = 'OTRO') = (genero_otro IS NOT NULL)),
        ADD CONSTRAINT ck_viajero_documento CHECK (documento ~ '^[A-Z0-9]{5,20}$'),
        ADD CONSTRAINT ck_viajero_telefono CHECK (telefono ~ '^\\+?[0-9]{7,15}$'),
        ADD CONSTRAINT ck_viajero_telefono_contacto CHECK (
          telefono_contacto ~ '^\\+?[0-9]{7,15}$')
    `);
    await q(
      `CREATE INDEX ix_viajero_documento ON viajero (tipo_documento, documento)`,
    );

    // 6. tarjeta_simulada.
    await q(`
      ALTER TABLE tarjeta_simulada
        ALTER COLUMN numero  TYPE VARCHAR(16),
        ALTER COLUMN titular TYPE VARCHAR(60)
    `);
    await q(`
      ALTER TABLE tarjeta_simulada
        ADD CONSTRAINT ck_tarjeta_numero CHECK (numero ~ '^[0-9]{16}$'),
        ADD CONSTRAINT ck_tarjeta_fin_de_mes CHECK (
          fecha_vencimiento = (date_trunc('month', fecha_vencimiento) + interval '1 month - 1 day')::date),
        ADD CONSTRAINT ck_tarjeta_saldo_entero CHECK (saldo = trunc(saldo))
    `);

    // 7. movimiento_financiero.
    await q(`
      ALTER TABLE movimiento_financiero
        ADD COLUMN saldo_posterior NUMERIC(12,2) NOT NULL,
        ADD COLUMN numero BIGINT GENERATED ALWAYS AS IDENTITY,
        ADD CONSTRAINT uq_movimiento_numero UNIQUE (numero),
        ADD CONSTRAINT ck_movimiento_saldo_posterior CHECK (
          saldo_posterior >= 0 AND saldo_posterior = trunc(saldo_posterior)),
        ADD CONSTRAINT ck_movimiento_monto_entero CHECK (monto = trunc(monto))
    `);
    await q(`
      CREATE INDEX ix_movimiento_tarjeta_fecha
        ON movimiento_financiero (id_tarjeta, fecha DESC, numero DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);

    // Clarificación 7: vacía las siete tablas (sin RESTART IDENTITY).
    await q(`
      TRUNCATE resolucion_afectacion, movimiento_financiero, tiquete, reserva,
               carrito, viajero, tarjeta_simulada
    `);

    // 7. movimiento_financiero (borrar `numero` borra su UNIQUE e identidad).
    await q(`DROP INDEX ix_movimiento_tarjeta_fecha`);
    await q(`
      ALTER TABLE movimiento_financiero
        DROP CONSTRAINT ck_movimiento_monto_entero,
        DROP CONSTRAINT ck_movimiento_saldo_posterior,
        DROP COLUMN numero,
        DROP COLUMN saldo_posterior
    `);

    // 6. tarjeta_simulada.
    await q(`
      ALTER TABLE tarjeta_simulada
        DROP CONSTRAINT ck_tarjeta_saldo_entero,
        DROP CONSTRAINT ck_tarjeta_fin_de_mes,
        DROP CONSTRAINT ck_tarjeta_numero
    `);
    await q(`
      ALTER TABLE tarjeta_simulada
        ALTER COLUMN numero  TYPE VARCHAR(19),
        ALTER COLUMN titular TYPE VARCHAR(100)
    `);

    // 5. viajero.
    await q(`DROP INDEX ix_viajero_documento`);
    await q(`
      ALTER TABLE viajero
        DROP CONSTRAINT ck_viajero_telefono_contacto,
        DROP CONSTRAINT ck_viajero_telefono,
        DROP CONSTRAINT ck_viajero_documento,
        DROP CONSTRAINT ck_viajero_genero_otro,
        DROP CONSTRAINT ck_viajero_genero,
        DROP CONSTRAINT ck_viajero_tipo_documento
    `);
    await q(`
      ALTER TABLE viajero
        DROP COLUMN genero_otro,
        DROP COLUMN tipo_documento,
        ALTER COLUMN genero            TYPE VARCHAR(40),
        ALTER COLUMN documento         TYPE VARCHAR(30),
        ALTER COLUMN telefono          TYPE VARCHAR(20),
        ALTER COLUMN telefono_contacto TYPE VARCHAR(20)
    `);
    await q(`
      ALTER TABLE viajero
        ADD CONSTRAINT viajero_documento_key UNIQUE (documento),
        ADD CONSTRAINT viajero_id_cliente_key UNIQUE (id_cliente)
    `);

    // 4. tiquete.
    await q(`
      ALTER TABLE tiquete
        DROP CONSTRAINT ck_tiquete_porcentaje,
        DROP COLUMN porcentaje_descuento
    `);

    // 3. reserva.
    await q(`DROP INDEX ix_reserva_carrito`);
    await q(`DROP INDEX uq_reserva_item_vuelo`);
    await q(`DROP INDEX ix_reserva_vuelo_estado_vencimiento`);
    await q(`DROP INDEX ix_reserva_cliente_estado`);
    await q(
      `CREATE INDEX ix_reserva_vuelo_estado ON reserva (codigo_vuelo, estado)`,
    );
    await q(`CREATE INDEX ix_reserva_cliente ON reserva (id_cliente)`);
    await q(`
      ALTER TABLE reserva
        DROP CONSTRAINT ck_reserva_cancelacion,
        DROP CONSTRAINT ck_reserva_pago,
        DROP CONSTRAINT ck_reserva_item,
        DROP CONSTRAINT ck_reserva_vencimiento,
        DROP CONSTRAINT fk_reserva_carrito,
        DROP CONSTRAINT ck_reserva_cantidad,
        DROP CONSTRAINT ck_reserva_clase
    `);
    await q(`
      ALTER TABLE reserva
        ADD CONSTRAINT ck_reserva_vencimiento CHECK (
          estado <> 'RESERVADA' OR fecha_vencimiento IS NOT NULL),
        DROP COLUMN cantidad_pasajeros,
        DROP COLUMN clase,
        DROP COLUMN fecha_cancelacion,
        DROP COLUMN fecha_pago,
        ALTER COLUMN codigo_reserva SET NOT NULL
    `);

    // 2. carrito.
    await q(`DROP TABLE carrito`);
  }
}
