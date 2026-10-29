import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Feature 006: base de datos de vuelos (ciudades, vuelos, sillas, promociones,
 * noticias, búsquedas) y las tablas mínimas y provisionales de reservas,
 * tiquetes, viajeros, tarjetas, movimientos y resoluciones (decisión T1).
 *
 * `reserva.id_carrito` queda sin llave foránea: la tabla `carrito` llega en la
 * iteración 3. Esa iteración también ajustará `viajero.documento`.
 *
 * Ciudades sembradas: 37 filas copiadas de `docs/fuente/ciudades.csv`,
 * entregado por Jerónimo Escudero Cuartas el 2026-10-29; coordenadas del
 * centro de cada ciudad. Quedan congeladas con la migración (no se lee el
 * archivo).
 */
export class BaseDeVuelos1793290000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);

    await q(`
      CREATE TABLE ciudad (
        id_ciudad                UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
        nombre                   VARCHAR(60)      NOT NULL UNIQUE,
        codigo_pais              CHAR(2)          NOT NULL,
        latitud                  DOUBLE PRECISION NOT NULL,
        longitud                 DOUBLE PRECISION NOT NULL,
        zona_horaria             VARCHAR(64)      NOT NULL,
        habilitada_internacional BOOLEAN          NOT NULL DEFAULT false,
        CONSTRAINT ck_ciudad_codigo_pais CHECK (codigo_pais ~ '^[A-Z]{2}$'),
        CONSTRAINT ck_ciudad_latitud CHECK (latitud BETWEEN -90 AND 90),
        CONSTRAINT ck_ciudad_longitud CHECK (longitud BETWEEN -180 AND 180)
      )
    `);

    await q(`
      CREATE TABLE vuelo (
        codigo_vuelo      INTEGER       GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
        id_ciudad_origen  UUID          NOT NULL REFERENCES ciudad(id_ciudad),
        id_ciudad_destino UUID          NOT NULL REFERENCES ciudad(id_ciudad),
        tipo              VARCHAR(13)   NOT NULL,
        salida            TIMESTAMPTZ   NOT NULL,
        duracion_minutos  INTEGER       NOT NULL,
        llegada           TIMESTAMPTZ   NOT NULL,
        costo_economica   NUMERIC(12,2) NOT NULL,
        costo_primera     NUMERIC(12,2) NOT NULL,
        estado            VARCHAR(10)   NOT NULL DEFAULT 'PROGRAMADO',
        imagen            VARCHAR(60)   NULL,
        puerta_embarque   VARCHAR(10)   NULL,
        version           INTEGER       NOT NULL DEFAULT 1,
        CONSTRAINT ck_vuelo_ciudades_distintas CHECK (id_ciudad_origen <> id_ciudad_destino),
        CONSTRAINT ck_vuelo_tipo CHECK (tipo IN ('NACIONAL', 'INTERNACIONAL')),
        CONSTRAINT ck_vuelo_duracion CHECK (duracion_minutos > 0),
        CONSTRAINT ck_vuelo_llegada CHECK (llegada = salida + duracion_minutos * interval '1 minute'),
        CONSTRAINT ck_vuelo_costo_economica CHECK (costo_economica > 0 AND costo_economica <= 99999999 AND costo_economica = trunc(costo_economica)),
        CONSTRAINT ck_vuelo_costo_primera CHECK (costo_primera > 0 AND costo_primera <= 99999999 AND costo_primera = trunc(costo_primera)),
        CONSTRAINT ck_vuelo_primera_mayor CHECK (costo_primera >= costo_economica),
        CONSTRAINT ck_vuelo_estado CHECK (estado IN ('PROGRAMADO', 'REALIZADO', 'CANCELADO')),
        CONSTRAINT ck_vuelo_imagen CHECK (imagen ~ '^vuelos/[0-9a-f-]{36}\\.(jpg|png|webp)$'),
        CONSTRAINT ck_vuelo_puerta CHECK (puerta_embarque ~ '^[A-Za-z0-9]{1,10}$'),
        CONSTRAINT ck_vuelo_version CHECK (version >= 1)
      )
    `);
    await q(`CREATE INDEX ix_vuelo_estado_salida ON vuelo (estado, salida)`);
    await q(
      `CREATE INDEX ix_vuelo_ruta_salida ON vuelo (id_ciudad_origen, id_ciudad_destino, salida)`,
    );

    await q(`
      CREATE TABLE silla (
        id_silla     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        codigo_vuelo INTEGER     NOT NULL REFERENCES vuelo(codigo_vuelo) ON DELETE CASCADE,
        numero       SMALLINT    NOT NULL,
        clase        VARCHAR(9)  NOT NULL,
        estado       VARCHAR(10) NOT NULL DEFAULT 'DISPONIBLE',
        CONSTRAINT uq_silla_vuelo_numero UNIQUE (codigo_vuelo, numero),
        CONSTRAINT ck_silla_numero CHECK (numero BETWEEN 1 AND 250),
        CONSTRAINT ck_silla_clase CHECK (clase IN ('PRIMERA', 'ECONOMICA')),
        CONSTRAINT ck_silla_estado CHECK (estado IN ('DISPONIBLE', 'OCUPADA'))
      )
    `);

    await q(`
      CREATE TABLE promocion (
        id_promocion         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        codigo_vuelo         INTEGER     NOT NULL REFERENCES vuelo(codigo_vuelo),
        porcentaje_descuento SMALLINT    NOT NULL,
        fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT now(),
        activa               BOOLEAN     NOT NULL DEFAULT true,
        CONSTRAINT ck_promocion_porcentaje CHECK (porcentaje_descuento BETWEEN 1 AND 90)
      )
    `);
    await q(`CREATE INDEX ix_promocion_vuelo ON promocion (codigo_vuelo)`);

    await q(`
      CREATE TABLE noticia (
        id_noticia        UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        tipo              VARCHAR(11)   NOT NULL,
        titulo            VARCHAR(150)  NOT NULL,
        contenido         VARCHAR(1000) NOT NULL,
        fecha_publicacion TIMESTAMPTZ   NOT NULL DEFAULT now(),
        codigo_vuelo      INTEGER       NOT NULL REFERENCES vuelo(codigo_vuelo),
        id_promocion      UUID          NULL REFERENCES promocion(id_promocion),
        CONSTRAINT ck_noticia_tipo CHECK (tipo IN ('VUELO', 'PROMOCION', 'CANCELACION')),
        CONSTRAINT ck_noticia_promocion CHECK ((tipo = 'PROMOCION') = (id_promocion IS NOT NULL))
      )
    `);
    await q(`
      CREATE UNIQUE INDEX uq_noticia_vuelo_cancelacion
        ON noticia (codigo_vuelo, tipo) WHERE tipo IN ('VUELO', 'CANCELACION')
    `);
    await q(`
      CREATE UNIQUE INDEX uq_noticia_promocion
        ON noticia (id_promocion) WHERE id_promocion IS NOT NULL
    `);
    await q(
      `CREATE INDEX ix_noticia_fecha ON noticia (fecha_publicacion DESC)`,
    );

    await q(`
      CREATE TABLE busqueda (
        id_busqueda UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        id_cliente  UUID        NOT NULL REFERENCES cliente(id_cliente) ON DELETE CASCADE,
        criterios   JSONB       NOT NULL,
        fecha_hora  TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT ck_busqueda_criterios CHECK (jsonb_typeof(criterios) = 'object')
      )
    `);
    await q(
      `CREATE INDEX ix_busqueda_cliente_fecha ON busqueda (id_cliente, fecha_hora DESC)`,
    );

    await q(`
      CREATE TABLE tarjeta_simulada (
        id_tarjeta        UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        id_cliente        UUID          NOT NULL REFERENCES cliente(id_cliente),
        numero            VARCHAR(19)   NOT NULL,
        fecha_vencimiento DATE          NOT NULL,
        titular           VARCHAR(100)  NOT NULL,
        tipo              VARCHAR(7)    NOT NULL,
        saldo             NUMERIC(12,2) NOT NULL DEFAULT 0,
        CONSTRAINT uq_tarjeta_cliente_numero UNIQUE (id_cliente, numero),
        CONSTRAINT ck_tarjeta_tipo CHECK (tipo IN ('CREDITO', 'DEBITO')),
        CONSTRAINT ck_tarjeta_saldo CHECK (saldo >= 0)
      )
    `);

    await q(`
      CREATE TABLE viajero (
        id_viajero        UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        documento         VARCHAR(30)  NOT NULL UNIQUE,
        nombres           VARCHAR(60)  NOT NULL,
        apellidos         VARCHAR(60)  NOT NULL,
        fecha_nacimiento  DATE         NOT NULL,
        genero            VARCHAR(40)  NOT NULL,
        telefono          VARCHAR(20)  NOT NULL,
        correo            VARCHAR(254) NOT NULL,
        nombre_contacto   VARCHAR(120) NOT NULL,
        telefono_contacto VARCHAR(20)  NOT NULL,
        id_cliente        UUID         NULL UNIQUE REFERENCES cliente(id_cliente) ON DELETE SET NULL
      )
    `);

    // id_carrito sin FK: la tabla carrito llega en la iteración 3 (T1).
    await q(`
      CREATE TABLE reserva (
        id_reserva        UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        codigo_reserva    VARCHAR(12)  NOT NULL UNIQUE,
        id_cliente        UUID         NOT NULL REFERENCES cliente(id_cliente),
        codigo_vuelo      INTEGER      NOT NULL REFERENCES vuelo(codigo_vuelo),
        id_carrito        UUID         NULL,
        id_reserva_origen UUID         NULL REFERENCES reserva(id_reserva),
        estado            VARCHAR(10)  NOT NULL,
        fecha_creacion    TIMESTAMPTZ  NOT NULL DEFAULT now(),
        fecha_vencimiento TIMESTAMPTZ  NULL,
        CONSTRAINT ck_reserva_codigo CHECK (codigo_reserva ~ '^R[0-9]{6,}$'),
        CONSTRAINT ck_reserva_origen_distinto CHECK (id_reserva_origen <> id_reserva),
        CONSTRAINT ck_reserva_estado CHECK (estado IN ('EN_CARRITO', 'RESERVADA', 'PAGADA', 'VENCIDA', 'CANCELADA')),
        CONSTRAINT ck_reserva_vencimiento CHECK (estado <> 'RESERVADA' OR fecha_vencimiento IS NOT NULL)
      )
    `);
    await q(
      `CREATE INDEX ix_reserva_vuelo_estado ON reserva (codigo_vuelo, estado)`,
    );
    await q(`CREATE INDEX ix_reserva_cliente ON reserva (id_cliente)`);
    await q(`CREATE INDEX ix_reserva_origen ON reserva (id_reserva_origen)`);
    await q(
      `CREATE SEQUENCE seq_codigo_reserva START 1 OWNED BY reserva.codigo_reserva`,
    );

    await q(`
      CREATE TABLE tiquete (
        id_tiquete         UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        id_reserva         UUID          NOT NULL REFERENCES reserva(id_reserva) ON DELETE CASCADE,
        id_viajero         UUID          NOT NULL REFERENCES viajero(id_viajero),
        clase              VARCHAR(9)    NOT NULL,
        precio_pagado      NUMERIC(12,2) NOT NULL,
        cambio_silla_usado BOOLEAN       NOT NULL DEFAULT false,
        id_silla           UUID          NULL UNIQUE REFERENCES silla(id_silla),
        CONSTRAINT ck_tiquete_clase CHECK (clase IN ('PRIMERA', 'ECONOMICA')),
        CONSTRAINT ck_tiquete_precio CHECK (precio_pagado >= 0 AND precio_pagado = trunc(precio_pagado))
      )
    `);
    await q(`CREATE INDEX ix_tiquete_reserva ON tiquete (id_reserva)`);

    await q(`
      CREATE TABLE movimiento_financiero (
        id_movimiento UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        id_tarjeta    UUID          NOT NULL REFERENCES tarjeta_simulada(id_tarjeta) ON DELETE CASCADE,
        id_reserva    UUID          NULL REFERENCES reserva(id_reserva),
        tipo          VARCHAR(9)    NOT NULL,
        monto         NUMERIC(12,2) NOT NULL,
        fecha         TIMESTAMPTZ   NOT NULL DEFAULT now(),
        CONSTRAINT ck_movimiento_tipo CHECK (tipo IN ('RECARGA', 'PAGO', 'REINTEGRO')),
        CONSTRAINT ck_movimiento_monto CHECK (monto > 0),
        CONSTRAINT ck_movimiento_reserva CHECK ((tipo = 'RECARGA') = (id_reserva IS NULL))
      )
    `);
    await q(`
      CREATE UNIQUE INDEX uq_movimiento_pago_reserva
        ON movimiento_financiero (id_reserva) WHERE tipo = 'PAGO'
    `);

    await q(`
      CREATE TABLE resolucion_afectacion (
        id_resolucion      UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        id_tiquete         UUID          NOT NULL UNIQUE REFERENCES tiquete(id_tiquete),
        tipo               VARCHAR(11)   NOT NULL,
        fecha              TIMESTAMPTZ   NOT NULL DEFAULT now(),
        monto_reintegrado  NUMERIC(12,2) NULL,
        codigo_vuelo_nuevo INTEGER       NULL REFERENCES vuelo(codigo_vuelo),
        CONSTRAINT ck_resolucion_tipo CHECK (tipo IN ('REPROGRAMAR', 'REUBICAR', 'REINTEGRAR')),
        CONSTRAINT ck_resolucion_coherencia CHECK (
          (tipo = 'REINTEGRAR' AND monto_reintegrado IS NOT NULL AND monto_reintegrado >= 0 AND codigo_vuelo_nuevo IS NULL)
          OR (tipo IN ('REPROGRAMAR', 'REUBICAR') AND monto_reintegrado IS NULL AND codigo_vuelo_nuevo IS NOT NULL))
      )
    `);

    for (const tabla of TABLAS) {
      await q(`ALTER TABLE ${tabla} ENABLE ROW LEVEL SECURITY`);
    }

    // Siembra con INSERT parametrizado (SEG-2).
    const columnas = [
      'nombre',
      'codigo_pais',
      'latitud',
      'longitud',
      'zona_horaria',
      'habilitada_internacional',
    ];
    const valores = CIUDADES.map(
      (_, f) =>
        `(${columnas.map((_c, c) => `$${f * columnas.length + c + 1}`).join(', ')})`,
    ).join(', ');
    await queryRunner.query(
      `INSERT INTO ciudad (${columnas.join(', ')}) VALUES ${valores}`,
      CIUDADES.flat(),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Dependientes primero. Las tablas del sprint 1 no se tocan.
    await queryRunner.query(`DROP SEQUENCE IF EXISTS seq_codigo_reserva`);
    for (const tabla of [...TABLAS].reverse()) {
      await queryRunner.query(`DROP TABLE IF EXISTS ${tabla}`);
    }
  }
}

/** En orden de creación (cada una depende solo de las anteriores). */
const TABLAS = [
  'ciudad',
  'vuelo',
  'silla',
  'promocion',
  'noticia',
  'busqueda',
  'tarjeta_simulada',
  'viajero',
  'reserva',
  'tiquete',
  'movimiento_financiero',
  'resolucion_afectacion',
];

/** [nombre, código de país, latitud, longitud, zona IANA, habilitada internacional]. 37 filas. */
const CIUDADES: [string, string, number, number, string, boolean][] = [
  ['Leticia', 'CO', -4.2153, -69.9406, 'America/Bogota', false],
  ['Medellín', 'CO', 6.2442, -75.5812, 'America/Bogota', true],
  ['Arauca', 'CO', 7.0847, -70.7591, 'America/Bogota', false],
  ['Barranquilla', 'CO', 10.9685, -74.7813, 'America/Bogota', false],
  ['Bogotá', 'CO', 4.711, -74.0721, 'America/Bogota', true],
  ['Cartagena', 'CO', 10.391, -75.4794, 'America/Bogota', true],
  ['Tunja', 'CO', 5.5353, -73.3678, 'America/Bogota', false],
  ['Manizales', 'CO', 5.0703, -75.5138, 'America/Bogota', false],
  ['Florencia', 'CO', 1.6144, -75.6062, 'America/Bogota', false],
  ['Yopal', 'CO', 5.3378, -72.3959, 'America/Bogota', false],
  ['Popayán', 'CO', 2.4448, -76.6147, 'America/Bogota', false],
  ['Valledupar', 'CO', 10.4631, -73.2532, 'America/Bogota', false],
  ['Quibdó', 'CO', 5.6947, -76.6611, 'America/Bogota', false],
  ['Montería', 'CO', 8.7479, -75.8814, 'America/Bogota', false],
  ['Inírida', 'CO', 3.8653, -67.9239, 'America/Bogota', false],
  ['San José del Guaviare', 'CO', 2.5729, -72.6459, 'America/Bogota', false],
  ['Neiva', 'CO', 2.9273, -75.2819, 'America/Bogota', false],
  ['Riohacha', 'CO', 11.5444, -72.9072, 'America/Bogota', false],
  ['Santa Marta', 'CO', 11.2408, -74.199, 'America/Bogota', false],
  ['Villavicencio', 'CO', 4.142, -73.6266, 'America/Bogota', false],
  ['Pasto', 'CO', 1.2136, -77.2811, 'America/Bogota', false],
  ['Cúcuta', 'CO', 7.8939, -72.5078, 'America/Bogota', false],
  ['Mocoa', 'CO', 1.1478, -76.6472, 'America/Bogota', false],
  ['Armenia', 'CO', 4.5339, -75.6811, 'America/Bogota', false],
  ['Pereira', 'CO', 4.8133, -75.6961, 'America/Bogota', true],
  ['San Andrés', 'CO', 12.5847, -81.7006, 'America/Bogota', false],
  ['Bucaramanga', 'CO', 7.1193, -73.1227, 'America/Bogota', false],
  ['Sincelejo', 'CO', 9.3047, -75.3978, 'America/Bogota', false],
  ['Ibagué', 'CO', 4.4389, -75.2322, 'America/Bogota', false],
  ['Cali', 'CO', 3.4516, -76.532, 'America/Bogota', true],
  ['Mitú', 'CO', 1.253, -70.234, 'America/Bogota', false],
  ['Puerto Carreño', 'CO', 6.189, -67.4859, 'America/Bogota', false],
  ['Madrid', 'ES', 40.4168, -3.7038, 'Europe/Madrid', true],
  ['Londres', 'GB', 51.5074, -0.1278, 'Europe/London', true],
  ['Nueva York', 'US', 40.7128, -74.006, 'America/New_York', true],
  [
    'Buenos Aires',
    'AR',
    -34.6037,
    -58.3816,
    'America/Argentina/Buenos_Aires',
    true,
  ],
  ['Miami', 'US', 25.7617, -80.1918, 'America/New_York', true],
];
