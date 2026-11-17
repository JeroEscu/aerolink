import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { siguienteCodigoReserva } from '../src/reservas/codigo-reserva';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';

const TABLAS = [
  'ciudad',
  'vuelo',
  'silla',
  'promocion',
  'noticia',
  'busqueda',
  'carrito',
  'reserva',
  'tiquete',
  'viajero',
  'tarjeta_simulada',
  'movimiento_financiero',
  'resolucion_afectacion',
];

const CHECK = { code: '23514' };
const UNICO = { code: '23505' };
const LLAVE = { code: '23503' };

describe('Base de vuelos: esquema, restricciones y semilla (e2e)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  // ---------------------------------------------------------------- ayudantes

  const idCiudad = async (nombre: string): Promise<string> => {
    const filas: { id_ciudad: string }[] = await ds.query(
      `SELECT id_ciudad FROM ciudad WHERE nombre = $1`,
      [nombre],
    );
    return filas[0].id_ciudad;
  };

  interface DatosVuelo {
    origen?: string;
    destino?: string;
    tipo?: string;
    salida?: string;
    duracion?: number;
    llegada?: string;
    costoEconomica?: number | string;
    costoPrimera?: number | string;
    estado?: string;
    imagen?: string | null;
    puerta?: string | null;
    version?: number;
  }

  const insertarVuelo = async (d: DatosVuelo = {}): Promise<number> => {
    const duracion = d.duracion ?? 45;
    const salida = d.salida ?? '2030-01-01T10:00:00Z';
    const filas: { codigo_vuelo: number }[] = await ds.query(
      `INSERT INTO vuelo (id_ciudad_origen, id_ciudad_destino, tipo, salida,
                          duracion_minutos, llegada, costo_economica, costo_primera,
                          estado, imagen, puerta_embarque, version)
       VALUES ($1, $2, $3, $4::timestamptz, $5::int,
               COALESCE($6::timestamptz, $4::timestamptz + $5::int * interval '1 minute'),
               $7, $8, COALESCE($9, 'PROGRAMADO'), $10, $11, COALESCE($12, 1))
       RETURNING codigo_vuelo`,
      [
        await idCiudad(d.origen ?? 'Pereira'),
        await idCiudad(d.destino ?? 'Bogotá'),
        d.tipo ?? 'NACIONAL',
        salida,
        duracion,
        d.llegada ?? null,
        d.costoEconomica ?? 100000,
        d.costoPrimera ?? 200000,
        d.estado ?? null,
        d.imagen ?? null,
        d.puerta ?? null,
        d.version ?? null,
      ],
    );
    return filas[0].codigo_vuelo;
  };

  const insertarCliente = async (): Promise<string> =>
    (await crearCuenta(ds)).id;

  let contadorViajero = 0;
  const insertarViajero = async (idCliente: string | null = null) => {
    contadorViajero += 1;
    const filas: { id_viajero: string }[] = await ds.query(
      `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento,
                            genero, telefono, correo, nombre_contacto, telefono_contacto, id_cliente)
       VALUES ('OTRO', $1, 'Ana', 'Pérez', '1990-05-20', 'FEMENINO', '3001234567',
               'ana@correo.co', 'Luis Pérez', '3007654321', $2)
       RETURNING id_viajero`,
      [`DOC${String(contadorViajero).padStart(6, '0')}`, idCliente],
    );
    return filas[0].id_viajero;
  };

  let contadorReserva = 0;
  const insertarReserva = async (
    codigoVuelo: number,
    idCliente: string,
    extra: {
      codigo?: string;
      estado?: string;
      vencimiento?: string | null;
      origen?: string | null;
    } = {},
  ): Promise<string> => {
    contadorReserva += 1;
    const filas: { id_reserva: string }[] = await ds.query(
      `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, id_reserva_origen,
                            estado, fecha_vencimiento, fecha_pago, fecha_cancelacion)
       VALUES ($1, $2, $3, $4, $5::varchar, $6::timestamptz,
               CASE WHEN $5::varchar = 'PAGADA' THEN now() END,
               CASE WHEN $5::varchar = 'CANCELADA' THEN now() END)
       RETURNING id_reserva`,
      [
        extra.codigo ?? `R${String(contadorReserva).padStart(6, '0')}`,
        idCliente,
        codigoVuelo,
        extra.origen ?? null,
        extra.estado ?? 'PAGADA',
        extra.vencimiento ?? null,
      ],
    );
    return filas[0].id_reserva;
  };

  const insertarSilla = async (codigoVuelo: number, numero: number) => {
    const filas: { id_silla: string }[] = await ds.query(
      `INSERT INTO silla (codigo_vuelo, numero, clase) VALUES ($1, $2, 'ECONOMICA')
       RETURNING id_silla`,
      [codigoVuelo, numero],
    );
    return filas[0].id_silla;
  };

  const insertarTiquete = async (
    idReserva: string,
    idViajero: string,
    idSilla: string | null = null,
  ): Promise<string> => {
    const filas: { id_tiquete: string }[] = await ds.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento, id_silla)
       VALUES ($1, $2, 'ECONOMICA', 100000, 0, $3) RETURNING id_tiquete`,
      [idReserva, idViajero, idSilla],
    );
    return filas[0].id_tiquete;
  };

  const insertarTarjeta = async (idCliente: string): Promise<string> => {
    const filas: { id_tarjeta: string }[] = await ds.query(
      `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
       VALUES ($1, '4111111111111111', '2030-12-31', 'Ana Pérez', 'CREDITO', 500000)
       RETURNING id_tarjeta`,
      [idCliente],
    );
    return filas[0].id_tarjeta;
  };

  const insertarMovimiento = (
    idTarjeta: string,
    tipo: string,
    idReserva: string | null,
  ) =>
    ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
       VALUES ($1, $2, $3, 1000, 1000)`,
      [idTarjeta, idReserva, tipo],
    );

  // ---------------------------------------------------------------------- B1

  describe('B1: esquema', () => {
    it('B1.1: las 13 tablas existen con RLS activado', async () => {
      const filas: { relname: string; relrowsecurity: boolean }[] =
        await ds.query(
          `SELECT relname, relrowsecurity FROM pg_class
           WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace
             AND relname = ANY($1)`,
          [TABLAS],
        );
      expect(filas.map((f) => f.relname).sort()).toEqual([...TABLAS].sort());
      for (const fila of filas) {
        expect({ tabla: fila.relname, rls: fila.relrowsecurity }).toEqual({
          tabla: fila.relname,
          rls: true,
        });
      }
    });

    it('B1.2: el primer vuelo es 1001, el segundo 1002, con estado y versión por defecto', async () => {
      await insertarVuelo();
      await insertarVuelo();
      const filas: Record<string, unknown>[] = await ds.query(
        `SELECT codigo_vuelo, estado, version FROM vuelo ORDER BY codigo_vuelo`,
      );
      expect(filas).toEqual([
        { codigo_vuelo: 1001, estado: 'PROGRAMADO', version: 1 },
        { codigo_vuelo: 1002, estado: 'PROGRAMADO', version: 1 },
      ]);
    });

    it('B1.2: no acepta un código de vuelo escrito a mano', async () => {
      await expect(
        ds.query(
          `INSERT INTO vuelo (codigo_vuelo, id_ciudad_origen, id_ciudad_destino, tipo, salida,
                              duracion_minutos, llegada, costo_economica, costo_primera)
           VALUES (5, $1, $2, 'NACIONAL', now(), 45, now() + interval '45 minutes', 1, 1)`,
          [await idCiudad('Pereira'), await idCiudad('Bogotá')],
        ),
      ).rejects.toMatchObject({ code: '428C9' });
    });

    describe('B1.3: restricciones de vuelo', () => {
      it.each([
        ['costo económico 0', { costoEconomica: 0, costoPrimera: 100 }],
        ['costo económico negativo', { costoEconomica: -5, costoPrimera: 100 }],
        ['costo económico con centavos', { costoEconomica: '100.50' }],
        ['costo primera con centavos', { costoPrimera: '200000.50' }],
        ['costo económico sobre el máximo', { costoEconomica: 100000000 }],
        [
          'costo primera sobre el máximo',
          { costoEconomica: 100, costoPrimera: 100000000 },
        ],
        [
          'costo primera menor que el económico',
          { costoEconomica: 200000, costoPrimera: 100000 },
        ],
        ['estado fuera de lo permitido', { estado: 'ATRASADO' }],
        ['tipo fuera de lo permitido', { tipo: 'REGIONAL' }],
        ['puerta con símbolos', { puerta: 'A-1' }],
        ['puerta vacía', { puerta: '' }],
        ['duración 0', { duracion: 0 }],
        ['versión 0', { version: 0 }],
        [
          'llegada distinta de salida más duración',
          { llegada: '2030-01-01T23:00:00Z' },
        ],
        ['imagen con formato inválido', { imagen: 'vuelos/../x.png' }],
      ] as [string, DatosVuelo][])('rechaza %s', async (_nombre, datos) => {
        await expect(insertarVuelo(datos)).rejects.toMatchObject(CHECK);
      });

      it('rechaza origen igual a destino', async () => {
        await expect(
          insertarVuelo({ origen: 'Bogotá', destino: 'Bogotá' }),
        ).rejects.toMatchObject(CHECK);
      });

      it('rechaza una puerta de más de 10 caracteres', async () => {
        await expect(
          insertarVuelo({ puerta: 'ABCDEFGHIJK' }),
        ).rejects.toMatchObject({ code: '22001' });
      });

      it('acepta puerta alfanumérica, imagen válida y el costo máximo', async () => {
        await insertarVuelo({
          puerta: 'A12',
          imagen: 'vuelos/123e4567-e89b-12d3-a456-426614174000.webp',
          costoEconomica: 99999999,
          costoPrimera: 99999999,
        });
      });

      it('acepta dos vuelos con la misma ruta y hora (la ventana la valida el backend)', async () => {
        await insertarVuelo();
        await insertarVuelo();
      });
    });

    it('B1.3: la silla es única por vuelo y número, con número entre 1 y 250', async () => {
      const vuelo = await insertarVuelo();
      await insertarSilla(vuelo, 1);
      await expect(insertarSilla(vuelo, 1)).rejects.toMatchObject(UNICO);
      await expect(insertarSilla(vuelo, 0)).rejects.toMatchObject(CHECK);
      await expect(insertarSilla(vuelo, 251)).rejects.toMatchObject(CHECK);
      const otro = await insertarVuelo();
      await insertarSilla(otro, 1);
    });

    it('B1.3: la promoción acepta de 1 a 90 y rechaza lo demás', async () => {
      const vuelo = await insertarVuelo();
      const insertar = (porcentaje: number) =>
        ds.query(
          `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento) VALUES ($1, $2)`,
          [vuelo, porcentaje],
        );
      await insertar(1);
      await insertar(90);
      await expect(insertar(0)).rejects.toMatchObject(CHECK);
      await expect(insertar(91)).rejects.toMatchObject(CHECK);
    });

    it('B1.3: la búsqueda exige criterios como objeto JSON y se borra con el cliente', async () => {
      const cliente = await insertarCliente();
      const insertar = (criterios: string) =>
        ds.query(
          `INSERT INTO busqueda (id_cliente, criterios) VALUES ($1, $2::jsonb)`,
          [cliente, criterios],
        );
      await insertar('{"origen":"Pereira"}');
      await expect(insertar('[1]')).rejects.toMatchObject(CHECK);
      await expect(insertar('"x"')).rejects.toMatchObject(CHECK);
      await ds.query(`DELETE FROM usuario WHERE id_usuario = $1`, [cliente]);
      const filas: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM busqueda`,
      );
      expect(filas[0].n).toBe('0');
    });

    it('B1.4: la reserva rechaza un id_carrito sin fila relacionada y un estado inválido', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      await expect(
        ds.query(
          `INSERT INTO reserva (id_cliente, codigo_vuelo, id_carrito, estado, clase, cantidad_pasajeros)
           VALUES ($1, $2, '123e4567-e89b-12d3-a456-426614174000', 'EN_CARRITO', 'ECONOMICA', 1)`,
          [cliente, vuelo],
        ),
      ).rejects.toMatchObject(LLAVE);
      await expect(
        insertarReserva(vuelo, cliente, { estado: 'ABIERTA' }),
      ).rejects.toMatchObject(CHECK);
    });

    it('B1.4: una reserva RESERVADA necesita fecha de vencimiento', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      await expect(
        insertarReserva(vuelo, cliente, { estado: 'RESERVADA' }),
      ).rejects.toMatchObject(CHECK);
      await insertarReserva(vuelo, cliente, {
        estado: 'RESERVADA',
        vencimiento: '2030-01-02T00:00:00Z',
      });
    });

    it('B1.4: la cadena de reservas acepta un origen y rechaza una reserva que proviene de sí misma', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      const origen = await insertarReserva(vuelo, cliente);
      await insertarReserva(vuelo, cliente, { origen });
      await expect(
        ds.query(`UPDATE reserva SET id_reserva_origen = id_reserva`),
      ).rejects.toMatchObject(CHECK);
    });

    it('B1.5: la misma silla en dos tiquetes se rechaza; varios sin silla se aceptan', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      const reserva = await insertarReserva(vuelo, cliente);
      const viajero = await insertarViajero();
      const silla = await insertarSilla(vuelo, 7);
      await insertarTiquete(reserva, viajero, silla);
      await expect(
        insertarTiquete(reserva, viajero, silla),
      ).rejects.toMatchObject(UNICO);
      await insertarTiquete(reserva, viajero);
      await insertarTiquete(reserva, viajero);
    });

    it('B1.5: una segunda resolución para el mismo tiquete se rechaza', async () => {
      const vuelo = await insertarVuelo();
      const nuevo = await insertarVuelo();
      const cliente = await insertarCliente();
      const reserva = await insertarReserva(vuelo, cliente);
      const tiquete = await insertarTiquete(reserva, await insertarViajero());
      const insertar = (
        tipo: string,
        monto: number | null,
        nuevoVuelo: number | null,
      ) =>
        ds.query(
          `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado, codigo_vuelo_nuevo)
           VALUES ($1, $2, $3, $4)`,
          [tiquete, tipo, monto, nuevoVuelo],
        );
      await insertar('REPROGRAMAR', null, nuevo);
      await expect(insertar('REINTEGRAR', 100, null)).rejects.toMatchObject(
        UNICO,
      );
    });

    it('B1.5: la resolución exige datos coherentes con su tipo', async () => {
      const vuelo = await insertarVuelo();
      const nuevo = await insertarVuelo();
      const cliente = await insertarCliente();
      const reserva = await insertarReserva(vuelo, cliente);
      const insertar = async (
        tipo: string,
        monto: number | null,
        nuevoVuelo: number | null,
      ): Promise<unknown> =>
        ds.query(
          `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado, codigo_vuelo_nuevo)
           VALUES ($1, $2, $3, $4)`,
          [
            await insertarTiquete(reserva, await insertarViajero()),
            tipo,
            monto,
            nuevoVuelo,
          ],
        );
      await expect(insertar('REINTEGRAR', null, null)).rejects.toMatchObject(
        CHECK,
      );
      await expect(insertar('REINTEGRAR', 100, nuevo)).rejects.toMatchObject(
        CHECK,
      );
      await expect(insertar('REUBICAR', null, null)).rejects.toMatchObject(
        CHECK,
      );
      await expect(insertar('REUBICAR', 100, nuevo)).rejects.toMatchObject(
        CHECK,
      );
      await expect(insertar('OTRA', null, nuevo)).rejects.toMatchObject(CHECK);
      await insertar('REINTEGRAR', 0, null);
      await insertar('REUBICAR', null, nuevo);
    });

    it('B1.6: un segundo PAGO de la misma reserva se rechaza; un REINTEGRO se acepta', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      const reserva = await insertarReserva(vuelo, cliente);
      const tarjeta = await insertarTarjeta(cliente);
      await insertarMovimiento(tarjeta, 'PAGO', reserva);
      await expect(
        insertarMovimiento(tarjeta, 'PAGO', reserva),
      ).rejects.toMatchObject(UNICO);
      await insertarMovimiento(tarjeta, 'REINTEGRO', reserva);
    });

    it('B1.6: la recarga no lleva reserva y los demás movimientos sí', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      const reserva = await insertarReserva(vuelo, cliente);
      const tarjeta = await insertarTarjeta(cliente);
      await insertarMovimiento(tarjeta, 'RECARGA', null);
      await expect(
        insertarMovimiento(tarjeta, 'RECARGA', reserva),
      ).rejects.toMatchObject(CHECK);
      await expect(
        insertarMovimiento(tarjeta, 'PAGO', null),
      ).rejects.toMatchObject(CHECK);
      await expect(
        insertarMovimiento(tarjeta, 'REGALO', reserva),
      ).rejects.toMatchObject(CHECK);
    });

    it('tarjeta: número único por cliente, tipo permitido y saldo no negativo', async () => {
      const cliente = await insertarCliente();
      await insertarTarjeta(cliente);
      await expect(insertarTarjeta(cliente)).rejects.toMatchObject(UNICO);
      const otro = await insertarCliente();
      await insertarTarjeta(otro);
      await expect(
        ds.query(
          `UPDATE tarjeta_simulada SET saldo = -1 WHERE id_cliente = $1`,
          [otro],
        ),
      ).rejects.toMatchObject(CHECK);
      await expect(
        ds.query(
          `UPDATE tarjeta_simulada SET tipo = 'PREPAGO' WHERE id_cliente = $1`,
          [otro],
        ),
      ).rejects.toMatchObject(CHECK);
    });

    it('viajero: sin claves únicas en documento ni en id_cliente (B2)', async () => {
      const cliente = await insertarCliente();
      await insertarViajero(cliente);
      await insertarViajero(cliente);
      await ds.query(
        `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, genero,
                              telefono, correo, nombre_contacto, telefono_contacto)
         SELECT tipo_documento, documento, 'A', 'B', '1990-01-01', 'FEMENINO', '3001234567',
                'a@b.co', 'C', '3001234567'
         FROM viajero LIMIT 1`,
      );
      const filas: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM viajero`,
      );
      expect(filas[0].n).toBe('3');
    });

    it('el precio del tiquete admite 0 y rechaza centavos y negativos', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      const reserva = await insertarReserva(vuelo, cliente);
      const viajero = await insertarViajero();
      const insertar = (precio: string) =>
        ds.query(
          `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
           VALUES ($1, $2, 'PRIMERA', $3, 0)`,
          [reserva, viajero, precio],
        );
      await insertar('0');
      await expect(insertar('10.5')).rejects.toMatchObject(CHECK);
      await expect(insertar('-1')).rejects.toMatchObject(CHECK);
    });

    it('B1.7: la noticia exige promoción solo en PROMOCION y siempre un vuelo', async () => {
      const vuelo = await insertarVuelo();
      const promocion: { id_promocion: string }[] = await ds.query(
        `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento) VALUES ($1, 10)
         RETURNING id_promocion`,
        [vuelo],
      );
      const idPromocion = promocion[0].id_promocion;
      const insertar = (
        tipo: string,
        codigoVuelo: number | null,
        id: string | null,
      ) =>
        ds.query(
          `INSERT INTO noticia (tipo, titulo, contenido, codigo_vuelo, id_promocion)
           VALUES ($1, 'T', 'C', $2, $3)`,
          [tipo, codigoVuelo, id],
        );
      await expect(insertar('PROMOCION', vuelo, null)).rejects.toMatchObject(
        CHECK,
      );
      await expect(insertar('VUELO', vuelo, idPromocion)).rejects.toMatchObject(
        CHECK,
      );
      await expect(
        insertar('CANCELACION', vuelo, idPromocion),
      ).rejects.toMatchObject(CHECK);
      await expect(insertar('VUELO', null, null)).rejects.toMatchObject({
        code: '23502',
      });
      await expect(insertar('OTRA', vuelo, null)).rejects.toMatchObject(CHECK);
      await insertar('PROMOCION', vuelo, idPromocion);
    });

    it('noticia: una VUELO y una CANCELACION por vuelo, y una por promoción', async () => {
      const vuelo = await insertarVuelo();
      const insertar = (tipo: string, id: string | null = null) =>
        ds.query(
          `INSERT INTO noticia (tipo, titulo, contenido, codigo_vuelo, id_promocion)
           VALUES ($1, 'T', 'C', $2, $3)`,
          [tipo, vuelo, id],
        );
      await insertar('VUELO');
      await expect(insertar('VUELO')).rejects.toMatchObject(UNICO);
      await insertar('CANCELACION');
      await expect(insertar('CANCELACION')).rejects.toMatchObject(UNICO);

      const promocion: { id_promocion: string }[] = await ds.query(
        `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento) VALUES ($1, 10)
         RETURNING id_promocion`,
        [vuelo],
      );
      await insertar('PROMOCION', promocion[0].id_promocion);
      await expect(
        insertar('PROMOCION', promocion[0].id_promocion),
      ).rejects.toMatchObject(UNICO);
      const otra: { id_promocion: string }[] = await ds.query(
        `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento) VALUES ($1, 20)
         RETURNING id_promocion`,
        [vuelo],
      );
      await insertar('PROMOCION', otra[0].id_promocion);
    });

    it('un vuelo con ventas no se puede borrar (las sillas sí caen con el vuelo)', async () => {
      const vuelo = await insertarVuelo();
      await insertarSilla(vuelo, 1);
      const cliente = await insertarCliente();
      await insertarReserva(vuelo, cliente);
      await expect(
        ds.query(`DELETE FROM vuelo WHERE codigo_vuelo = $1`, [vuelo]),
      ).rejects.toMatchObject(LLAVE);
      await ds.query(`DELETE FROM reserva`);
      await ds.query(`DELETE FROM vuelo WHERE codigo_vuelo = $1`, [vuelo]);
      const sillas: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM silla`,
      );
      expect(sillas[0].n).toBe('0');
    });
  });

  // ---------------------------------------------------------------------- B2

  describe('B2: catálogo de ciudades', () => {
    interface FilaCiudad {
      nombre: string;
      codigo_pais: string;
      latitud: number;
      longitud: number;
      zona_horaria: string;
      habilitada_internacional: boolean;
    }
    const ciudades = (): Promise<FilaCiudad[]> =>
      ds.query(`SELECT * FROM ciudad ORDER BY nombre`);

    it('B2.1: hay 37 ciudades con nombres únicos y los países esperados', async () => {
      const filas = await ciudades();
      expect(filas).toHaveLength(37);
      expect(new Set(filas.map((f) => f.nombre)).size).toBe(37);
      const porPais = (codigo: string) =>
        filas.filter((f) => f.codigo_pais === codigo).map((f) => f.nombre);
      expect(porPais('CO')).toHaveLength(32);
      expect(porPais('ES')).toEqual(['Madrid']);
      expect(porPais('GB')).toEqual(['Londres']);
      expect(porPais('US').sort()).toEqual(['Miami', 'Nueva York']);
      expect(porPais('AR')).toEqual(['Buenos Aires']);
    });

    it('B2.2: las habilitadas para vuelos internacionales son las 10 de RF-06', async () => {
      const filas = await ciudades();
      expect(
        filas
          .filter((f) => f.habilitada_internacional)
          .map((f) => f.nombre)
          .sort(),
      ).toEqual(
        [
          'Pereira',
          'Bogotá',
          'Medellín',
          'Cali',
          'Cartagena',
          'Madrid',
          'Londres',
          'Nueva York',
          'Buenos Aires',
          'Miami',
        ].sort(),
      );
    });

    it('B2.3: cada país existe en `pais`, cada zona la reconoce PostgreSQL y las coordenadas están en rango', async () => {
      const sinPais: unknown[] = await ds.query(
        `SELECT c.nombre FROM ciudad c LEFT JOIN pais p ON p.codigo = c.codigo_pais
         WHERE p.codigo IS NULL`,
      );
      expect(sinPais).toEqual([]);

      const sinZona: unknown[] = await ds.query(
        `SELECT c.nombre FROM ciudad c
         LEFT JOIN pg_timezone_names z ON z.name = c.zona_horaria
         WHERE z.name IS NULL`,
      );
      expect(sinZona).toEqual([]);

      const filas = await ciudades();
      for (const f of filas) {
        expect(f.latitud).toBeGreaterThanOrEqual(-90);
        expect(f.latitud).toBeLessThanOrEqual(90);
        expect(f.longitud).toBeGreaterThanOrEqual(-180);
        expect(f.longitud).toBeLessThanOrEqual(180);
        if (f.codigo_pais === 'CO') {
          expect(f.zona_horaria).toBe('America/Bogota');
        }
      }
    });

    it('B2.3: algunas coordenadas y zonas clave coinciden con el CSV', async () => {
      const filas = await ciudades();
      const de = (nombre: string) => filas.find((f) => f.nombre === nombre);
      expect(de('Pereira')).toMatchObject({
        latitud: 4.8133,
        longitud: -75.6961,
      });
      expect(de('Madrid')).toMatchObject({ zona_horaria: 'Europe/Madrid' });
      expect(de('Buenos Aires')).toMatchObject({
        zona_horaria: 'America/Argentina/Buenos_Aires',
      });
    });

    it('B2.4: rechaza un codigo_pais que no son dos letras mayúsculas', async () => {
      for (const codigo of ['co', 'COL', 'C1', 'C']) {
        await expect(
          ds.query(
            `INSERT INTO ciudad (nombre, codigo_pais, latitud, longitud, zona_horaria)
             VALUES ('Prueba', $1, 0, 0, 'America/Bogota')`,
            [codigo],
          ),
        ).rejects.toMatchObject({
          code: expect.stringMatching(/^(23514|22001)$/) as string,
        });
      }
    });

    it('rechaza coordenadas fuera de rango y un nombre repetido', async () => {
      const insertar = (nombre: string, lat: number, lon: number) =>
        ds.query(
          `INSERT INTO ciudad (nombre, codigo_pais, latitud, longitud, zona_horaria)
           VALUES ($1, 'CO', $2, $3, 'America/Bogota')`,
          [nombre, lat, lon],
        );
      await expect(insertar('X', 91, 0)).rejects.toMatchObject(CHECK);
      await expect(insertar('X', 0, -181)).rejects.toMatchObject(CHECK);
      await expect(insertar('Bogotá', 0, 0)).rejects.toMatchObject(UNICO);
    });

    it('limpiarBase conserva las ciudades', async () => {
      await limpiarBase(ds);
      expect(await ciudades()).toHaveLength(37);
    });
  });

  // ---------------------------------------------------------------------- B9

  describe('B9: código de reserva', () => {
    it('B9.1: tras limpiar, el generador entrega R000001 y R000002', async () => {
      expect(await siguienteCodigoReserva(ds.manager)).toBe('R000001');
      expect(await siguienteCodigoReserva(ds.manager)).toBe('R000002');
    });

    it('B9.2: rechaza un código repetido o con formato inválido', async () => {
      const vuelo = await insertarVuelo();
      const cliente = await insertarCliente();
      await insertarReserva(vuelo, cliente, { codigo: 'R000001' });
      await expect(
        insertarReserva(vuelo, cliente, { codigo: 'R000001' }),
      ).rejects.toMatchObject(UNICO);
      for (const codigo of [
        'R00001',
        'r000002',
        '000002',
        'R00000A',
        'X000002',
      ]) {
        await expect(
          insertarReserva(vuelo, cliente, { codigo }),
        ).rejects.toMatchObject(CHECK);
      }
      await insertarReserva(vuelo, cliente, { codigo: 'R1234567' });
    });

    it('la secuencia seq_codigo_reserva empieza en 1 y se reinicia al limpiar', async () => {
      const siguiente = async (): Promise<string> => {
        const filas: { n: string }[] = await ds.query(
          `SELECT nextval('seq_codigo_reserva') AS n`,
        );
        return filas[0].n;
      };
      expect(await siguiente()).toBe('1');
      expect(await siguiente()).toBe('2');
      await limpiarBase(ds);
      expect(await siguiente()).toBe('1');
    });
  });
});
