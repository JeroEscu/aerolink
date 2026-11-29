import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearReserva, crearVuelo } from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';

const NUEVAS = [
  'ciudad',
  'vuelo',
  'silla',
  'promocion',
  'noticia',
  'busqueda',
  'reserva',
  'tiquete',
  'viajero',
  'tarjeta_simulada',
  'movimiento_financiero',
  'resolucion_afectacion',
  'checkin',
  'mensaje',
  'recomendacion',
  'recomendacion_vuelo',
];
const SEIS_DE_RESERVAS = [
  'resolucion_afectacion',
  'movimiento_financiero',
  'tiquete',
  'reserva',
  'viajero',
  'tarjeta_simulada',
];
const DEL_SPRINT_1 = [
  'usuario',
  'cliente',
  'recuperacion_contrasena',
  'pais',
  'departamento',
  'municipio',
];

const npm = (script: string) =>
  execSync(`npm run ${script}`, {
    cwd: resolve(__dirname, '..'),
    env: process.env,
    stdio: 'pipe',
  });

describe('Migraciones Recomendaciones, MensajeSinRespuesta, Mensajeria, Checkin, SinPuertaDeEmbarque, ResolucionAutomatica, BaseDeReservas y BaseDeVuelos: vaciar, revertir y volver a aplicar (e2e)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    // No deja a root a las demás suites.
    await limpiarBase(ds);
    await app.close();
  });

  const tablasExistentes = async (): Promise<string[]> => {
    const filas: { tablename: string }[] = await ds.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    return filas.map((f) => f.tablename);
  };

  const secuencia = async (): Promise<unknown[]> =>
    ds.query(
      `SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 'seq_codigo_reserva'`,
    );

  const cuentasRoot = async (): Promise<string> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM usuario WHERE tipo = 'ROOT'`,
    );
    return filas[0].n;
  };

  const conteo = async (tabla: string): Promise<number> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM ${tabla}`,
    );
    return Number(filas[0].n);
  };

  const columnas = async (tabla: string): Promise<string[]> => {
    const filas: { column_name: string }[] = await ds.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1`,
      [tabla],
    );
    return filas.map((f) => f.column_name);
  };

  const restricciones = async (tabla: string): Promise<string[]> => {
    const filas: { conname: string }[] = await ds.query(
      `SELECT conname FROM pg_constraint WHERE conrelid = $1::regclass`,
      [tabla],
    );
    return filas.map((f) => f.conname);
  };

  const revertir = (veces: number) => {
    for (let i = 0; i < veces; i++) {
      npm('migration:revert');
    }
  };

  const estadoDeLaSecuencia = async (): Promise<string> => {
    const filas: { last_value: string; is_called: boolean }[] = await ds.query(
      `SELECT last_value, is_called FROM seq_codigo_reserva`,
    );
    return `${filas[0].last_value}/${String(filas[0].is_called)}`;
  };

  /** Siembra las seis tablas con el esquema provisional (BaseDeVuelos). */
  const sembrarProvisional = async (idCliente: string, codigoVuelo: number) => {
    const reserva: { id_reserva: string }[] = await ds.query(
      `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado)
       VALUES ('R' || lpad(nextval('seq_codigo_reserva')::text, 6, '0'), $1, $2, 'PAGADA')
       RETURNING id_reserva`,
      [idCliente, codigoVuelo],
    );
    const viajero: { id_viajero: string }[] = await ds.query(
      `INSERT INTO viajero (documento, nombres, apellidos, fecha_nacimiento, genero,
                            telefono, correo, nombre_contacto, telefono_contacto)
       VALUES ('DOCPROVISIONAL1234567890123456', 'Ana', 'Pérez', '1990-05-20',
               'Texto libre que ya no es válido', '1', 'a@b.co', 'C', '2')
       RETURNING id_viajero`,
    );
    const tiquete: { id_tiquete: string }[] = await ds.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado)
       VALUES ($1, $2, 'ECONOMICA', 1000) RETURNING id_tiquete`,
      [reserva[0].id_reserva, viajero[0].id_viajero],
    );
    const tarjeta: { id_tarjeta: string }[] = await ds.query(
      `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
       VALUES ($1, '4111-1111-1111-1111', '2030-12-15', 'Ana Pérez', 'CREDITO', 1000.5)
       RETURNING id_tarjeta`,
      [idCliente],
    );
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto)
       VALUES ($1, $2, 'PAGO', 1000)`,
      [tarjeta[0].id_tarjeta, reserva[0].id_reserva],
    );
    await ds.query(
      `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado)
       VALUES ($1, 'REINTEGRAR', 1000)`,
      [tiquete[0].id_tiquete],
    );
  };

  /** Siembra `carrito` y las seis tablas con el esquema definitivo. */
  const sembrarDefinitivo = async (idCliente: string, codigoVuelo: number) => {
    await ds.query(`INSERT INTO carrito (id_cliente) VALUES ($1)`, [idCliente]);
    const reserva: { id_reserva: string }[] = await ds.query(
      `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado, fecha_pago)
       VALUES ('R' || lpad(nextval('seq_codigo_reserva')::text, 6, '0'), $1, $2, 'PAGADA', now())
       RETURNING id_reserva`,
      [idCliente, codigoVuelo],
    );
    await ds.query(
      `INSERT INTO reserva (id_cliente, codigo_vuelo, id_carrito, estado, clase, cantidad_pasajeros)
       SELECT $1, $2, id_carrito, 'EN_CARRITO', 'ECONOMICA', 2 FROM carrito`,
      [idCliente, codigoVuelo],
    );
    const viajero: { id_viajero: string }[] = await ds.query(
      `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento,
                            genero, telefono, correo, nombre_contacto, telefono_contacto, id_cliente)
       VALUES ('PASAPORTE', 'ABC12345', 'Ana', 'Pérez', '1990-05-20', 'FEMENINO',
               '3001234567', 'a@b.co', 'C', '3001234568', $1)
       RETURNING id_viajero`,
      [idCliente],
    );
    const tiquete: { id_tiquete: string }[] = await ds.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
       VALUES ($1, $2, 'ECONOMICA', 1000, 15) RETURNING id_tiquete`,
      [reserva[0].id_reserva, viajero[0].id_viajero],
    );
    const tarjeta: { id_tarjeta: string }[] = await ds.query(
      `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
       VALUES ($1, '4111111111111111', '2030-12-31', 'Ana Pérez', 'CREDITO', 0)
       RETURNING id_tarjeta`,
      [idCliente],
    );
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
       VALUES ($1, $2, 'PAGO', 1000, 0)`,
      [tarjeta[0].id_tarjeta, reserva[0].id_reserva],
    );
    await ds.query(
      `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado)
       VALUES ($1, 'REINTEGRAR', 1000)`,
      [tiquete[0].id_tiquete],
    );
  };

  const comprobarEsquemaDefinitivo = async (conRoot = true) => {
    expect(await tablasExistentes()).toContain('carrito');
    expect(await columnas('reserva')).toEqual(
      expect.arrayContaining([
        'fecha_pago',
        'fecha_cancelacion',
        'clase',
        'cantidad_pasajeros',
      ]),
    );
    expect(await columnas('tiquete')).toContain('porcentaje_descuento');
    expect(await columnas('resolucion_afectacion')).toContain('automatica');
    expect(await columnas('viajero')).toEqual(
      expect.arrayContaining(['tipo_documento', 'genero_otro']),
    );
    expect(await columnas('movimiento_financiero')).toEqual(
      expect.arrayContaining(['saldo_posterior', 'numero']),
    );
    expect(await restricciones('viajero')).not.toContain(
      'viajero_documento_key',
    );
    const rls: { relrowsecurity: boolean }[] = await ds.query(
      `SELECT relrowsecurity FROM pg_class WHERE relname = 'carrito'`,
    );
    expect(rls[0].relrowsecurity).toBe(true);
    expect(await conteo('ciudad')).toBe(37);
    if (conRoot) {
      expect(await cuentasRoot()).toBe('1');
    }
  };

  it('E2, E3: vacía las seis tablas al aplicar; revertir restaura BaseDeVuelos y se vuelven a aplicar las cinco', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const cliente = (await crearCuenta(ds)).id;
    expect(await cuentasRoot()).toBe('1');
    try {
      // ---- E2: del esquema provisional al definitivo (revierte Recomendaciones, MensajeSinRespuesta, Mensajeria, Checkin, SinPuertaDeEmbarque, ResolucionAutomatica y BaseDeReservas).
      revertir(7);
      expect(await tablasExistentes()).not.toContain('carrito');
      const vuelo = await crearVuelo(ds);
      await ds.query(
        `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento) VALUES ($1, 10)`,
        [vuelo.codigo],
      );
      await ds.query(
        `INSERT INTO noticia (tipo, titulo, contenido, codigo_vuelo)
         VALUES ('VUELO', 'T', 'C', $1)`,
        [vuelo.codigo],
      );
      await ds.query(
        `INSERT INTO busqueda (id_cliente, criterios) VALUES ($1, '{}'::jsonb)`,
        [cliente],
      );
      await sembrarProvisional(cliente, vuelo.codigo);
      for (const tabla of SEIS_DE_RESERVAS) {
        expect(await conteo(tabla)).toBe(1);
      }
      const otras = [
        'vuelo',
        'promocion',
        'noticia',
        'busqueda',
        'ciudad',
        'usuario',
        'cliente',
      ];
      const antes: number[] = [];
      for (const tabla of otras) {
        antes.push(await conteo(tabla));
      }
      const secuenciaAntes = await estadoDeLaSecuencia();

      npm('migration:run');
      for (const tabla of [...SEIS_DE_RESERVAS, 'carrito']) {
        expect({ tabla, filas: await conteo(tabla) }).toEqual({
          tabla,
          filas: 0,
        });
      }
      for (const [n, tabla] of otras.entries()) {
        expect({ tabla, filas: await conteo(tabla) }).toEqual({
          tabla,
          filas: antes[n],
        });
      }
      expect(await estadoDeLaSecuencia()).toBe(secuenciaAntes);
      await comprobarEsquemaDefinitivo();

      // ---- E3: revertir con datos en las tablas de la 015.
      await sembrarDefinitivo(cliente, vuelo.codigo);
      revertir(7);
      let tablas = await tablasExistentes();
      expect(tablas).not.toContain('carrito');
      expect(await columnas('reserva')).not.toContain('fecha_pago');
      expect(await columnas('tiquete')).not.toContain('porcentaje_descuento');
      expect(await columnas('viajero')).not.toContain('tipo_documento');
      expect(await columnas('movimiento_financiero')).not.toContain(
        'saldo_posterior',
      );
      expect(await restricciones('viajero')).toEqual(
        expect.arrayContaining([
          'viajero_documento_key',
          'viajero_id_cliente_key',
        ]),
      );
      const codigo: { is_nullable: string }[] = await ds.query(
        `SELECT is_nullable FROM information_schema.columns
         WHERE table_name = 'reserva' AND column_name = 'codigo_reserva'`,
      );
      expect(codigo[0].is_nullable).toBe('NO');
      for (const tabla of SEIS_DE_RESERVAS) {
        expect(await conteo(tabla)).toBe(0);
      }
      expect(await conteo('vuelo')).toBe(1);

      // ---- Tercera reversa: BaseDeVuelos.
      revertir(1);
      tablas = await tablasExistentes();
      for (const tabla of NUEVAS) {
        expect(tablas).not.toContain(tabla);
      }
      for (const tabla of DEL_SPRINT_1) {
        expect(tablas).toContain(tabla);
      }
      expect(await secuencia()).toHaveLength(0);
      const paises: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM pais`,
      );
      expect(paises[0].n).toBe('249');
      expect(await cuentasRoot()).toBe('1');

      // ---- Se aplican de nuevo las seis.
      npm('migration:run');
      tablas = await tablasExistentes();
      for (const tabla of NUEVAS) {
        expect(tablas).toContain(tabla);
      }
      expect(await secuencia()).toHaveLength(1);
      await comprobarEsquemaDefinitivo();
    } finally {
      // Si algo falló a medias, deja la base con todas las migraciones.
      npm('migration:run');
    }
  }, 240_000);

  it('E2 (021): SinPuertaDeEmbarque quita la columna y su CHECK; revertirla los devuelve vacíos y reaplicarla funciona', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    try {
      expect(await columnas('vuelo')).not.toContain('puerta_embarque');
      expect(await restricciones('vuelo')).not.toContain('ck_vuelo_puerta');
      const vuelo = await crearVuelo(ds);

      revertir(5);
      expect(await columnas('vuelo')).toContain('puerta_embarque');
      expect(await restricciones('vuelo')).toContain('ck_vuelo_puerta');
      const vacia: { puerta_embarque: string | null }[] = await ds.query(
        `SELECT puerta_embarque FROM vuelo WHERE codigo_vuelo = $1`,
        [vuelo.codigo],
      );
      expect(vacia).toEqual([{ puerta_embarque: null }]);
      // El CHECK de antes vuelve activo.
      await expect(
        ds.query(`UPDATE vuelo SET puerta_embarque = 'A-1'`),
      ).rejects.toMatchObject({ code: '23514' });
      await ds.query(`UPDATE vuelo SET puerta_embarque = 'A3'`);

      npm('migration:run');
      expect(await columnas('vuelo')).not.toContain('puerta_embarque');
      expect(await restricciones('vuelo')).not.toContain('ck_vuelo_puerta');
      expect(await conteo('vuelo')).toBe(1);

      // Revertir otra vez: la puerta borrada no se recupera.
      revertir(5);
      const otra: { puerta_embarque: string | null }[] = await ds.query(
        `SELECT puerta_embarque FROM vuelo`,
      );
      expect(otra).toEqual([{ puerta_embarque: null }]);
    } finally {
      npm('migration:run');
    }
  }, 240_000);

  it('F1.1: revertir ResolucionAutomatica quita `automatica` y aplicarla la repone en falso para las filas existentes', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const cliente = (await crearCuenta(ds)).id;
    try {
      const vuelo = await crearVuelo(ds);
      await sembrarDefinitivo(cliente, vuelo.codigo);
      const antes: { automatica: boolean }[] = await ds.query(
        `SELECT automatica FROM resolucion_afectacion`,
      );
      expect(antes).toEqual([{ automatica: false }]);

      revertir(6);
      expect(await columnas('resolucion_afectacion')).not.toContain(
        'automatica',
      );
      // Solo se quitó la columna: la fila se conserva.
      expect(await conteo('resolucion_afectacion')).toBe(1);

      npm('migration:run');
      const despues: { automatica: boolean }[] = await ds.query(
        `SELECT automatica FROM resolucion_afectacion`,
      );
      expect(despues).toEqual([{ automatica: false }]);
      const definicion: { column_default: string; is_nullable: string }[] =
        await ds.query(
          `SELECT column_default, is_nullable FROM information_schema.columns
           WHERE table_name = 'resolucion_afectacion' AND column_name = 'automatica'`,
        );
      expect(definicion[0].is_nullable).toBe('NO');
      expect(definicion[0].column_default).toBe('false');
    } finally {
      npm('migration:run');
    }
  }, 240_000);

  it('DB1 (022): Checkin crea `checkin` con sus columnas, restricciones y RLS; revertirla la quita y reaplicarla funciona', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const cliente = (await crearCuenta(ds)).id;
    try {
      expect(await columnas('checkin')).toEqual(
        expect.arrayContaining([
          'id_checkin',
          'id_tiquete',
          'id_cliente',
          'fecha_hora',
          'modalidad',
          'estado',
          'fecha_anulacion',
          'codigo_qr',
          'correo_pasabordo',
        ]),
      );
      expect(await restricciones('checkin')).toEqual(
        expect.arrayContaining([
          'ck_checkin_modalidad',
          'ck_checkin_estado',
          'ck_checkin_anulacion',
          'ck_checkin_cliente',
        ]),
      );
      const rls: { relrowsecurity: boolean }[] = await ds.query(
        `SELECT relrowsecurity FROM pg_class WHERE relname = 'checkin'`,
      );
      expect(rls[0].relrowsecurity).toBe(true);

      const vuelo = await crearVuelo(ds);
      const reserva = await crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: cliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      });
      const [t1, t2] = reserva.idsTiquete;
      const insertar = (
        tiquete: string,
        modalidad: string,
        idCliente: string | null,
        estado: string,
        anulacion: string | null,
        qr: string,
      ) =>
        ds.query(
          `INSERT INTO checkin (id_tiquete, id_cliente, modalidad, estado, fecha_anulacion,
                                codigo_qr, correo_pasabordo)
           VALUES ($1, $2, $3, $4, $5, $6, 'a@example.test')`,
          [tiquete, idCliente, modalidad, estado, anulacion, qr],
        );
      const rechaza = (p: Promise<unknown>, restriccion: string) =>
        expect(p).rejects.toMatchObject({ constraint: restriccion });

      // Valores por defecto: estado CONFIRMADO y fecha_hora = ahora.
      await insertar(t1, 'RAPIDO', null, 'CONFIRMADO', null, 'qr-1');
      const fila: { estado: string; fecha_hora: Date }[] = await ds.query(
        `SELECT estado, fecha_hora FROM checkin WHERE id_tiquete = $1`,
        [t1],
      );
      expect(fila[0].estado).toBe('CONFIRMADO');
      expect(fila[0].fecha_hora).toBeInstanceOf(Date);

      // Único por tiquete y por código QR.
      await expect(
        insertar(t1, 'RAPIDO', null, 'CONFIRMADO', null, 'qr-2'),
      ).rejects.toMatchObject({ code: '23505' });
      await expect(
        insertar(t2, 'RAPIDO', null, 'CONFIRMADO', null, 'qr-1'),
      ).rejects.toMatchObject({ code: '23505' });
      // Modalidad y estado válidos.
      await rechaza(
        insertar(t2, 'OTRA', null, 'CONFIRMADO', null, 'qr-3'),
        'ck_checkin_modalidad',
      );
      await rechaza(
        insertar(t2, 'RAPIDO', null, 'PENDIENTE', null, 'qr-3'),
        'ck_checkin_estado',
      );
      // fecha_anulacion solo en ANULADO.
      await rechaza(
        insertar(
          t2,
          'RAPIDO',
          null,
          'CONFIRMADO',
          '2026-12-01T00:00:00Z',
          'qr-3',
        ),
        'ck_checkin_anulacion',
      );
      await rechaza(
        insertar(t2, 'RAPIDO', null, 'ANULADO', null, 'qr-3'),
        'ck_checkin_anulacion',
      );
      // id_cliente solo en IDENTIFICADO.
      await rechaza(
        insertar(t2, 'RAPIDO', cliente, 'CONFIRMADO', null, 'qr-3'),
        'ck_checkin_cliente',
      );
      await rechaza(
        insertar(t2, 'IDENTIFICADO', null, 'CONFIRMADO', null, 'qr-3'),
        'ck_checkin_cliente',
      );
      // Claves foráneas: tiquete y cliente deben existir.
      await expect(
        insertar(
          '00000000-0000-4000-8000-000000000000',
          'RAPIDO',
          null,
          'CONFIRMADO',
          null,
          'qr-3',
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await expect(
        insertar(
          t2,
          'IDENTIFICADO',
          '00000000-0000-4000-8000-000000000000',
          'CONFIRMADO',
          null,
          'qr-3',
        ),
      ).rejects.toMatchObject({ code: '23503' });
      // Combinaciones válidas.
      await insertar(
        t2,
        'IDENTIFICADO',
        cliente,
        'ANULADO',
        '2026-12-01T00:00:00Z',
        'qr-3',
      );
      expect(await conteo('checkin')).toBe(2);

      // Revertir la quita; el resto del esquema sigue.
      revertir(4);
      expect(await tablasExistentes()).not.toContain('checkin');
      expect(await tablasExistentes()).toContain('tiquete');
      expect(await conteo('tiquete')).toBe(2);

      // Aplicar de nuevo la deja vacía y con las mismas restricciones.
      npm('migration:run');
      expect(await conteo('checkin')).toBe(0);
      expect(await restricciones('checkin')).toEqual(
        expect.arrayContaining(['ck_checkin_anulacion', 'ck_checkin_cliente']),
      );
    } finally {
      npm('migration:run');
    }
  }, 240_000);

  it('DB4 (024): Mensajeria crea `mensaje` con sus restricciones, índices y RLS; revertirla la quita y reaplicarla funciona', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const cliente = (await crearCuenta(ds)).id;
    const admin = (
      await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      })
    ).id;
    try {
      expect(await columnas('mensaje')).toEqual(
        expect.arrayContaining([
          'id_mensaje',
          'id_cliente',
          'id_administrador',
          'id_mensaje_original',
          'contenido',
          'fecha_hora',
          'estado',
          'fecha_vista',
        ]),
      );
      expect(await restricciones('mensaje')).toEqual(
        expect.arrayContaining([
          'ck_mensaje_estado',
          'ck_mensaje_contenido',
          'ck_mensaje_forma',
        ]),
      );
      const rls: { relrowsecurity: boolean }[] = await ds.query(
        `SELECT relrowsecurity FROM pg_class WHERE relname = 'mensaje'`,
      );
      expect(rls[0].relrowsecurity).toBe(true);
      const indices: { indexname: string }[] = await ds.query(
        `SELECT indexname FROM pg_indexes WHERE tablename = 'mensaje'`,
      );
      expect(indices.map((i) => i.indexname)).toEqual(
        expect.arrayContaining([
          'uq_mensaje_respuesta',
          'ix_mensaje_cliente',
          'ix_mensaje_pendiente',
        ]),
      );

      const original = async (
        contenido: string,
        estado = 'PENDIENTE',
      ): Promise<string> => {
        const f: { id_mensaje: string }[] = await ds.query(
          `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, $2, $3)
           RETURNING id_mensaje`,
          [cliente, contenido, estado],
        );
        return f[0].id_mensaje;
      };
      const respuesta = (
        idOriginal: string | null,
        idAdmin: string | null,
        estado: string,
        contenido = 'Respuesta',
        vista: string | null = null,
      ) =>
        ds.query(
          `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido,
                                estado, fecha_vista)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [cliente, idAdmin, idOriginal, contenido, estado, vista],
        );
      const rechaza = (p: Promise<unknown>, restriccion: string) =>
        expect(p).rejects.toMatchObject({ constraint: restriccion });

      // Valores por defecto y combinación válida de un mensaje.
      const m1 = await original('Hola');
      const fila: { fecha_hora: Date; fecha_vista: Date | null }[] =
        await ds.query(
          `SELECT fecha_hora, fecha_vista FROM mensaje WHERE id_mensaje = $1`,
          [m1],
        );
      expect(fila[0].fecha_hora).toBeInstanceOf(Date);
      expect(fila[0].fecha_vista).toBeNull();

      // Estado válido.
      await rechaza(original('X', 'OTRO'), 'ck_mensaje_estado');
      // Contenido de 1 a 1000 caracteres, sin contar los espacios de los extremos.
      await rechaza(original('   '), 'ck_mensaje_contenido');
      // Más de 1000: VARCHAR(1000) rechaza antes que el CHECK.
      await expect(original('a'.repeat(1001))).rejects.toMatchObject({
        code: '22001',
      });
      await original('a'.repeat(1000));
      await original('😀'.repeat(1000));
      // Forma: un original no lleva administrador, original ni fecha vista; una respuesta lleva los tres y RESPONDIDO.
      await rechaza(
        ds.query(
          `INSERT INTO mensaje (id_cliente, id_administrador, contenido, estado)
           VALUES ($1, $2, 'X', 'PENDIENTE')`,
          [cliente, admin],
        ),
        'ck_mensaje_forma',
      );
      await rechaza(
        ds.query(
          `INSERT INTO mensaje (id_cliente, contenido, estado, fecha_vista)
           VALUES ($1, 'X', 'PENDIENTE', now())`,
          [cliente],
        ),
        'ck_mensaje_forma',
      );
      await rechaza(respuesta(m1, null, 'RESPONDIDO'), 'ck_mensaje_forma');
      await rechaza(respuesta(null, admin, 'RESPONDIDO'), 'ck_mensaje_forma');
      await rechaza(respuesta(m1, admin, 'PENDIENTE'), 'ck_mensaje_forma');
      // Claves foráneas: cliente, administrador y original deben existir.
      const inexistente = '00000000-0000-4000-8000-000000000000';
      await expect(
        ds.query(
          `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, 'X', 'PENDIENTE')`,
          [inexistente],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await expect(
        respuesta(m1, inexistente, 'RESPONDIDO'),
      ).rejects.toMatchObject({ code: '23503' });
      await expect(
        respuesta(inexistente, admin, 'RESPONDIDO'),
      ).rejects.toMatchObject({ code: '23503' });

      // Una respuesta válida y, al mismo original, una segunda falla por el índice único parcial.
      await respuesta(m1, admin, 'RESPONDIDO', 'Primera');
      await expect(
        respuesta(m1, admin, 'RESPONDIDO', 'Segunda'),
      ).rejects.toMatchObject({
        code: '23505',
        constraint: 'uq_mensaje_respuesta',
      });
      // El índice no limita a los originales (id_mensaje_original nulo).
      await original('Otro original');

      const antes = await conteo('mensaje');
      expect(antes).toBeGreaterThan(3);

      // Revertir la quita; el resto del esquema sigue.
      revertir(3);
      expect(await tablasExistentes()).not.toContain('mensaje');
      expect(await tablasExistentes()).toContain('checkin');
      expect(await tablasExistentes()).toContain('cliente');

      // Aplicar de nuevo la deja vacía y con las mismas restricciones.
      npm('migration:run');
      expect(await conteo('mensaje')).toBe(0);
      expect(await restricciones('mensaje')).toEqual(
        expect.arrayContaining(['ck_mensaje_forma', 'ck_mensaje_contenido']),
      );
    } finally {
      npm('migration:run');
    }
  }, 240_000);

  it('MS7 (024): MensajeSinRespuesta permite la marca sin texto solo como respuesta sin fecha_vista; revertirla devuelve el original a PENDIENTE y borra la marca', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const cliente = (await crearCuenta(ds)).id;
    const admin = (
      await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      })
    ).id;
    try {
      expect(await restricciones('mensaje')).toContain('ck_mensaje_marca');
      const nulable: { is_nullable: string }[] = await ds.query(
        `SELECT is_nullable FROM information_schema.columns
         WHERE table_name = 'mensaje' AND column_name = 'contenido'`,
      );
      expect(nulable[0].is_nullable).toBe('YES');

      const original = async (
        contenido: string | null,
        estado = 'PENDIENTE',
      ) => {
        const f: { id_mensaje: string }[] = await ds.query(
          `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, $2, $3)
           RETURNING id_mensaje`,
          [cliente, contenido, estado],
        );
        return f[0].id_mensaje;
      };
      const respuesta = (
        idOriginal: string,
        contenido: string | null,
        vista: string | null = null,
      ) =>
        ds.query(
          `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido,
                                estado, fecha_vista)
           VALUES ($1, $2, $3, $4, 'RESPONDIDO', $5)`,
          [cliente, admin, idOriginal, contenido, vista],
        );
      const rechaza = (p: Promise<unknown>) =>
        expect(p).rejects.toMatchObject({ constraint: 'ck_mensaje_marca' });

      // Un mensaje del cliente sin texto se rechaza; una marca con fecha_vista, también.
      await rechaza(original(null));
      const m1 = await original('Hola');
      await rechaza(respuesta(m1, null, '2026-12-01T00:00:00Z'));
      // El texto de una respuesta o de un original sigue de 1 a 1000 caracteres.
      await expect(respuesta(m1, '   ')).rejects.toMatchObject({
        constraint: 'ck_mensaje_contenido',
      });

      // Una marca válida; después ni otra marca ni una respuesta (índice único).
      await respuesta(m1, null);
      await expect(respuesta(m1, null)).rejects.toMatchObject({
        code: '23505',
        constraint: 'uq_mensaje_respuesta',
      });
      await expect(respuesta(m1, 'Texto')).rejects.toMatchObject({
        code: '23505',
        constraint: 'uq_mensaje_respuesta',
      });
      await ds.query(
        `UPDATE mensaje SET estado = 'RESPONDIDO' WHERE id_mensaje = $1`,
        [m1],
      );
      // Un original con una respuesta de texto queda como estaba.
      const m2 = await original('Otro', 'RESPONDIDO');
      await respuesta(m2, 'Con texto');

      // Revertir: m1 vuelve a PENDIENTE, la marca desaparece y m2 conserva su respuesta.
      revertir(2);
      expect(await restricciones('mensaje')).not.toContain('ck_mensaje_marca');
      const originales: { id_mensaje: string; estado: string }[] =
        await ds.query(
          `SELECT id_mensaje, estado FROM mensaje WHERE id_mensaje_original IS NULL`,
        );
      expect(originales.find((o) => o.id_mensaje === m1)?.estado).toBe(
        'PENDIENTE',
      );
      expect(originales.find((o) => o.id_mensaje === m2)?.estado).toBe(
        'RESPONDIDO',
      );
      expect(await conteo('mensaje')).toBe(3);
      await expect(
        ds.query(
          `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, NULL, 'PENDIENTE')`,
          [cliente],
        ),
      ).rejects.toMatchObject({ code: '23502' });

      // Se aplica de nuevo.
      npm('migration:run');
      expect(await restricciones('mensaje')).toContain('ck_mensaje_marca');
      expect(await conteo('mensaje')).toBe(3);
      await respuesta(m1, null);
    } finally {
      npm('migration:run');
    }
  }, 240_000);

  it('DB5 (026): Recomendaciones agrega las columnas y las dos tablas con CHECK y RLS; revertirla las quita y reaplicarla funciona', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const cliente = (await crearCuenta(ds)).id;
    try {
      expect(await columnas('usuario')).toContain('fecha_ultima_actividad');
      expect(await columnas('cliente')).toContain(
        'fecha_calculo_recomendacion',
      );
      expect(await columnas('recomendacion')).toEqual(
        expect.arrayContaining([
          'id_recomendacion',
          'id_cliente',
          'fecha_generacion',
          'vista',
          'notificada_por_correo',
          'fecha_notificacion',
        ]),
      );
      expect(await columnas('recomendacion_vuelo')).toEqual(
        expect.arrayContaining(['id_recomendacion', 'codigo_vuelo', 'puntaje']),
      );
      for (const tabla of ['recomendacion', 'recomendacion_vuelo']) {
        const rls: { relrowsecurity: boolean }[] = await ds.query(
          `SELECT relrowsecurity FROM pg_class WHERE relname = $1`,
          [tabla],
        );
        expect(rls[0].relrowsecurity).toBe(true);
      }
      // P5a: la cuenta existente tiene fecha de actividad (NOT NULL).
      const actividad: { fecha_ultima_actividad: Date | null }[] =
        await ds.query(
          `SELECT fecha_ultima_actividad FROM usuario WHERE id_usuario = $1`,
          [cliente],
        );
      expect(actividad[0].fecha_ultima_actividad).not.toBeNull();

      // CHECK de coherencia del correo (D1).
      await expect(
        ds.query(
          `INSERT INTO recomendacion (id_cliente, notificada_por_correo) VALUES ($1, true)`,
          [cliente],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        ds.query(
          `INSERT INTO recomendacion (id_cliente, fecha_notificacion) VALUES ($1, now())`,
          [cliente],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      const vuelo = await crearVuelo(ds);
      const r: { id_recomendacion: string }[] = await ds.query(
        `INSERT INTO recomendacion (id_cliente, notificada_por_correo, fecha_notificacion)
         VALUES ($1, true, now()) RETURNING id_recomendacion`,
        [cliente],
      );
      await expect(
        ds.query(
          `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje) VALUES ($1, $2, 0)`,
          [r[0].id_recomendacion, vuelo.codigo],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await ds.query(
        `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje) VALUES ($1, $2, 3)`,
        [r[0].id_recomendacion, vuelo.codigo],
      );

      revertir(1);
      const tablas = await tablasExistentes();
      expect(tablas).not.toContain('recomendacion');
      expect(tablas).not.toContain('recomendacion_vuelo');
      expect(await columnas('usuario')).not.toContain('fecha_ultima_actividad');
      expect(await columnas('cliente')).not.toContain(
        'fecha_calculo_recomendacion',
      );
      expect(await conteo('vuelo')).toBe(1);

      npm('migration:run');
      expect(await tablasExistentes()).toContain('recomendacion_vuelo');
      expect(await columnas('usuario')).toContain('fecha_ultima_actividad');
    } finally {
      npm('migration:run');
    }
  }, 240_000);

  it('E2.3: sobre una base sin tablas (la del CI) las migraciones terminan sin error y dejan el esquema definitivo', async () => {
    await limpiarBase(ds);
    try {
      // Revierte todas las migraciones: queda solo la tabla de migraciones.
      for (let i = 0; i < 20; i++) {
        const antes = await tablasExistentes();
        if (!antes.includes('usuario')) {
          break;
        }
        npm('migration:revert');
      }
      const tablas = await tablasExistentes();
      for (const tabla of [...NUEVAS, ...DEL_SPRINT_1, 'carrito']) {
        expect(tablas).not.toContain(tabla);
      }
      npm('migration:run');
      await comprobarEsquemaDefinitivo(false);
      expect(await conteo('reserva')).toBe(0);
      expect(await conteo('carrito')).toBe(0);
    } finally {
      npm('migration:run');
    }
  }, 300_000);
});
