import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearVuelo } from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

const CHECK = { code: '23514' };
const UNICO = { code: '23505' };
const LLAVE = { code: '23503' };
const NULO = { code: '23502' };

type Fila = Record<string, unknown>;

describe('Base de reservas: esquema definitivo y restricciones (e2e)', () => {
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

  /** INSERT parametrizado a partir de un objeto columna → valor. */
  const insertar = async (
    tabla: string,
    columnas: Fila,
    retorno?: string,
  ): Promise<Fila> => {
    const nombres = Object.keys(columnas);
    const filas: Fila[] = await ds.query(
      `INSERT INTO ${tabla} (${nombres.join(', ')})
       VALUES (${nombres.map((_n, i) => `$${i + 1}`).join(', ')})
       ${retorno ? `RETURNING ${retorno}` : ''}`,
      Object.values(columnas),
    );
    return filas[0];
  };

  const crearCliente = async (): Promise<string> => (await crearCuenta(ds)).id;

  const crearCarrito = async (idCliente: string): Promise<string> =>
    (await insertar('carrito', { id_cliente: idCliente }, 'id_carrito'))
      .id_carrito as string;

  let contador = 0;

  const reserva = async (
    codigoVuelo: number,
    idCliente: string,
    extra: Fila = {},
  ): Promise<string> => {
    contador += 1;
    const estado = (extra.estado as string | undefined) ?? 'PAGADA';
    const base: Fila = {
      id_cliente: idCliente,
      codigo_vuelo: codigoVuelo,
      estado,
    };
    if (estado === 'EN_CARRITO') {
      base.clase = 'ECONOMICA';
      base.cantidad_pasajeros = 1;
    } else {
      base.codigo_reserva = `R${String(contador).padStart(6, '0')}`;
    }
    if (estado === 'PAGADA') base.fecha_pago = new Date();
    if (estado === 'CANCELADA') base.fecha_cancelacion = new Date();
    if (estado === 'RESERVADA' || estado === 'VENCIDA') {
      base.fecha_vencimiento = new Date(Date.now() + 3_600_000);
    }
    return (await insertar('reserva', { ...base, ...extra }, 'id_reserva'))
      .id_reserva as string;
  };

  const viajero = async (extra: Fila = {}): Promise<string> => {
    contador += 1;
    return (
      await insertar(
        'viajero',
        {
          tipo_documento: 'CEDULA_CIUDADANIA',
          documento: `DOC${String(contador).padStart(6, '0')}`,
          nombres: 'Ana',
          apellidos: 'Pérez',
          fecha_nacimiento: '1990-05-20',
          genero: 'FEMENINO',
          telefono: '3001234567',
          correo: 'ana@correo.co',
          nombre_contacto: 'Luis Pérez',
          telefono_contacto: '+573007654321',
          ...extra,
        },
        'id_viajero',
      )
    ).id_viajero as string;
  };

  const tarjeta = async (
    idCliente: string,
    extra: Fila = {},
  ): Promise<string> => {
    contador += 1;
    return (
      await insertar(
        'tarjeta_simulada',
        {
          id_cliente: idCliente,
          numero: String(4000000000000000 + contador),
          fecha_vencimiento: '2030-12-31',
          titular: 'Ana Pérez',
          tipo: 'CREDITO',
          saldo: 0,
          ...extra,
        },
        'id_tarjeta',
      )
    ).id_tarjeta as string;
  };

  const movimiento = async (extra: Fila): Promise<Fila> =>
    insertar(
      'movimiento_financiero',
      { tipo: 'RECARGA', monto: 1000, saldo_posterior: 1000, ...extra },
      'id_movimiento, numero',
    );

  const tiquete = (idReserva: string, idViajero: string, extra: Fila = {}) =>
    insertar('tiquete', {
      id_reserva: idReserva,
      id_viajero: idViajero,
      clase: 'ECONOMICA',
      precio_pagado: 100000,
      porcentaje_descuento: 0,
      ...extra,
    });

  const escenario = async () => {
    const vuelo = (await crearVuelo(ds)).codigo;
    const cliente = await crearCliente();
    return { vuelo, cliente };
  };

  // --------------------------------------------------------------------- E1.1

  it('E1.1: carrito existe con RLS y las columnas nuevas están con su tipo y nulabilidad', async () => {
    const rls: { relrowsecurity: boolean }[] = await ds.query(
      `SELECT relrowsecurity FROM pg_class WHERE relname = 'carrito' AND relkind = 'r'`,
    );
    expect(rls).toEqual([{ relrowsecurity: true }]);

    const columnas: {
      table_name: string;
      column_name: string;
      data_type: string;
      character_maximum_length: number | null;
      is_nullable: string;
    }[] = await ds.query(
      `SELECT table_name, column_name, data_type, character_maximum_length, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name IN ('carrito','reserva','tiquete','viajero','tarjeta_simulada','movimiento_financiero')`,
    );
    const de = (t: string, c: string) =>
      columnas.find((x) => x.table_name === t && x.column_name === c);
    const esperado = (
      t: string,
      c: string,
      tipo: string,
      largo: number | null,
      nulo: 'YES' | 'NO',
    ) =>
      expect(de(t, c)).toMatchObject({
        data_type: tipo,
        character_maximum_length: largo,
        is_nullable: nulo,
      });

    esperado('carrito', 'id_cliente', 'uuid', null, 'NO');
    esperado('reserva', 'codigo_reserva', 'character varying', 12, 'YES');
    esperado('reserva', 'fecha_pago', 'timestamp with time zone', null, 'YES');
    esperado(
      'reserva',
      'fecha_cancelacion',
      'timestamp with time zone',
      null,
      'YES',
    );
    esperado('reserva', 'clase', 'character varying', 9, 'YES');
    esperado('reserva', 'cantidad_pasajeros', 'smallint', null, 'YES');
    esperado('tiquete', 'porcentaje_descuento', 'smallint', null, 'NO');
    esperado('viajero', 'tipo_documento', 'character varying', 20, 'NO');
    esperado('viajero', 'documento', 'character varying', 20, 'NO');
    esperado('viajero', 'genero', 'character varying', 20, 'NO');
    esperado('viajero', 'genero_otro', 'character varying', 40, 'YES');
    esperado('viajero', 'telefono', 'character varying', 16, 'NO');
    esperado('viajero', 'telefono_contacto', 'character varying', 16, 'NO');
    esperado('viajero', 'id_cliente', 'uuid', null, 'YES');
    esperado('tarjeta_simulada', 'numero', 'character varying', 16, 'NO');
    esperado('tarjeta_simulada', 'titular', 'character varying', 60, 'NO');
    esperado('movimiento_financiero', 'saldo_posterior', 'numeric', null, 'NO');
    esperado('movimiento_financiero', 'numero', 'bigint', null, 'NO');

    const indices: { indexname: string }[] = await ds.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const nombres = indices.map((i) => i.indexname);
    for (const esperadoIndice of [
      'ix_reserva_cliente_estado',
      'ix_reserva_vuelo_estado_vencimiento',
      'uq_reserva_item_vuelo',
      'ix_reserva_carrito',
      'ix_reserva_origen',
      'ix_viajero_documento',
      'ix_movimiento_tarjeta_fecha',
      'uq_movimiento_pago_reserva',
    ]) {
      expect(nombres).toContain(esperadoIndice);
    }
    expect(nombres).not.toContain('ix_reserva_vuelo_estado');
    expect(nombres).not.toContain('ix_reserva_cliente');
    expect(nombres).not.toContain('viajero_documento_key');
    expect(nombres).not.toContain('viajero_id_cliente_key');
  });

  // --------------------------------------------------------------------- E1.2

  it('E1.2: un segundo carrito para el mismo cliente se rechaza; el carrito cae con el cliente', async () => {
    const cliente = await crearCliente();
    await crearCarrito(cliente);
    await expect(crearCarrito(cliente)).rejects.toMatchObject(UNICO);
    await crearCarrito(await crearCliente());
    await ds.query(`DELETE FROM carrito WHERE id_cliente = $1`, [cliente]);
    await crearCarrito(cliente);
  });

  it('E1.2: una reserva con un id_carrito inexistente se rechaza', async () => {
    const { vuelo, cliente } = await escenario();
    await expect(
      reserva(vuelo, cliente, {
        estado: 'EN_CARRITO',
        id_carrito: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).rejects.toMatchObject(LLAVE);
  });

  it('E1.2: vaciar el carrito borra sus ítems (B6)', async () => {
    const { vuelo, cliente } = await escenario();
    const carrito = await crearCarrito(cliente);
    await reserva(vuelo, cliente, {
      estado: 'EN_CARRITO',
      id_carrito: carrito,
    });
    await ds.query(`DELETE FROM carrito WHERE id_carrito = $1`, [carrito]);
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM reserva`,
    );
    expect(filas[0].n).toBe('0');
  });

  // --------------------------------------------------------------------- E1.3

  describe('E1.3: reserva', () => {
    it('acepta varias reservas sin código (ítems de carritos distintos)', async () => {
      const { vuelo, cliente } = await escenario();
      const otro = await crearCliente();
      await reserva(vuelo, cliente, {
        estado: 'EN_CARRITO',
        id_carrito: await crearCarrito(cliente),
      });
      await reserva(vuelo, otro, {
        estado: 'EN_CARRITO',
        id_carrito: await crearCarrito(otro),
      });
    });

    it('rechaza un código repetido y uno con formato inválido', async () => {
      const { vuelo, cliente } = await escenario();
      await reserva(vuelo, cliente, { codigo_reserva: 'R000100' });
      await expect(
        reserva(vuelo, cliente, { codigo_reserva: 'R000100' }),
      ).rejects.toMatchObject(UNICO);
      await expect(
        reserva(vuelo, cliente, { codigo_reserva: 'X000101' }),
      ).rejects.toMatchObject(CHECK);
    });

    it('rechaza una clase fuera de PRIMERA/ECONOMICA', async () => {
      const { vuelo, cliente } = await escenario();
      await expect(
        reserva(vuelo, cliente, {
          estado: 'EN_CARRITO',
          id_carrito: await crearCarrito(cliente),
          clase: 'BUSINESS',
        }),
      ).rejects.toMatchObject(CHECK);
    });

    it('acepta 1 a 5 pasajeros y rechaza 0 y 6', async () => {
      const { vuelo, cliente } = await escenario();
      const carrito = await crearCarrito(cliente);
      const vuelo2 = (await crearVuelo(ds)).codigo;
      for (const n of [0, 6]) {
        await expect(
          reserva(vuelo, cliente, {
            estado: 'EN_CARRITO',
            id_carrito: carrito,
            cantidad_pasajeros: n,
          }),
        ).rejects.toMatchObject(CHECK);
      }
      await reserva(vuelo, cliente, {
        estado: 'EN_CARRITO',
        id_carrito: carrito,
        cantidad_pasajeros: 5,
      });
      await reserva(vuelo2, cliente, {
        estado: 'EN_CARRITO',
        id_carrito: carrito,
        cantidad_pasajeros: 1,
      });
    });
  });

  // --------------------------------------------------------------------- E1.4

  it('E1.4: dos viajeros con el mismo tipo, número e id_cliente se aceptan (B2)', async () => {
    const { vuelo, cliente } = await escenario();
    const vuelo2 = (await crearVuelo(ds)).codigo;
    const comun = {
      documento: 'ABC12345',
      tipo_documento: 'PASAPORTE',
      id_cliente: cliente,
    };
    const v1 = await viajero(comun);
    const v2 = await viajero(comun);
    await tiquete(await reserva(vuelo, cliente), v1);
    await tiquete(await reserva(vuelo2, cliente), v2);
    expect(v1).not.toBe(v2);
  });

  // --------------------------------------------------------------------- E1.5

  describe('E1.5: tiquete', () => {
    it('exige porcentaje_descuento y lo limita a 0 a 90', async () => {
      const { vuelo, cliente } = await escenario();
      const r = await reserva(vuelo, cliente);
      const v = await viajero();
      await expect(
        insertar('tiquete', {
          id_reserva: r,
          id_viajero: v,
          clase: 'ECONOMICA',
          precio_pagado: 1000,
        }),
      ).rejects.toMatchObject(NULO);
      for (const p of [-1, 91]) {
        await expect(
          tiquete(r, v, { porcentaje_descuento: p }),
        ).rejects.toMatchObject(CHECK);
      }
      await tiquete(r, v, { porcentaje_descuento: 0 });
      await tiquete(r, v, { porcentaje_descuento: 90 });
    });
  });

  // --------------------------------------------------------------------- E1.6

  describe('E1.6: tarjeta_simulada', () => {
    it('rechaza un número que no tiene 16 dígitos', async () => {
      const cliente = await crearCliente();
      await expect(
        tarjeta(cliente, { numero: '411111111111111' }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        tarjeta(cliente, { numero: '41111111111111111' }),
      ).rejects.toMatchObject({ code: '22001' });
      await tarjeta(cliente, { numero: '4111111111111111' });
    });

    it('rechaza un número de 16 caracteres no numéricos con CHECK', async () => {
      const cliente = await crearCliente();
      await expect(
        tarjeta(cliente, { numero: '41111111111111AA' }),
      ).rejects.toMatchObject(CHECK);
    });

    it('rechaza un titular de más de 60 caracteres y acepta uno de 60', async () => {
      const cliente = await crearCliente();
      await expect(
        tarjeta(cliente, { titular: 'A'.repeat(61) }),
      ).rejects.toMatchObject({ code: '22001' });
      await tarjeta(cliente, { titular: 'A'.repeat(60) });
    });

    it('acepta el mismo número en dos clientes y lo rechaza dos veces en uno (W1)', async () => {
      const a = await crearCliente();
      const b = await crearCliente();
      await tarjeta(a, { numero: '4222222222222222' });
      await tarjeta(b, { numero: '4222222222222222' });
      await expect(
        tarjeta(a, { numero: '4222222222222222' }),
      ).rejects.toMatchObject(UNICO);
    });
  });

  // --------------------------------------------------------------------- E1.7

  describe('E1.7: movimiento_financiero', () => {
    it('rechaza sin saldo_posterior, con uno negativo y con monto 0', async () => {
      const cliente = await crearCliente();
      const t = await tarjeta(cliente);
      await expect(
        insertar('movimiento_financiero', {
          id_tarjeta: t,
          tipo: 'RECARGA',
          monto: 1000,
        }),
      ).rejects.toMatchObject(NULO);
      await expect(
        movimiento({ id_tarjeta: t, saldo_posterior: -1 }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        movimiento({ id_tarjeta: t, monto: 0 }),
      ).rejects.toMatchObject(CHECK);
      await movimiento({ id_tarjeta: t, saldo_posterior: 0 });
    });
  });

  // --------------------------------------------------------------------- E1.8

  describe('E1.8: restricciones de las clarificaciones 2 a 5', () => {
    // Clarificación 2: numero consecutivo.
    it('movimiento.numero es consecutivo y no se escribe a mano', async () => {
      const t = await tarjeta(await crearCliente());
      const a = await movimiento({ id_tarjeta: t });
      const b = await movimiento({ id_tarjeta: t });
      expect(Number(b.numero)).toBe(Number(a.numero) + 1);
      await expect(
        movimiento({ id_tarjeta: t, numero: 99 }),
      ).rejects.toBeDefined();
    });

    // Clarificación 3: género.
    it('el género OTRO exige texto y los demás no lo admiten', async () => {
      await expect(viajero({ genero: 'OTRO' })).rejects.toMatchObject(CHECK);
      await expect(
        viajero({ genero: 'FEMENINO', genero_otro: 'Algo' }),
      ).rejects.toMatchObject(CHECK);
      await expect(viajero({ genero: 'ROBOT' })).rejects.toMatchObject(CHECK);
      await viajero({ genero: 'OTRO', genero_otro: 'Agénero' });
      await viajero({ genero: 'PREFIERO_NO_DECIRLO' });
    });

    // Clarificación 4: coherencia por estado.
    it('EN_CARRITO exige carrito, clase, cantidad y no admite código ni vencimiento', async () => {
      const { vuelo, cliente } = await escenario();
      const carrito = await crearCarrito(cliente);
      const item = { estado: 'EN_CARRITO', id_carrito: carrito };
      await expect(
        reserva(vuelo, cliente, { ...item, id_carrito: null }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, { ...item, clase: null }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, { ...item, cantidad_pasajeros: null }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, { ...item, codigo_reserva: 'R000200' }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, {
          ...item,
          fecha_vencimiento: new Date(),
        }),
      ).rejects.toMatchObject(CHECK);
      await reserva(vuelo, cliente, item);
    });

    it('los demás estados exigen código y no admiten carrito, clase ni cantidad', async () => {
      const { vuelo, cliente } = await escenario();
      const carrito = await crearCarrito(cliente);
      await expect(
        reserva(vuelo, cliente, { codigo_reserva: null }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, { id_carrito: carrito }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, { clase: 'ECONOMICA' }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, { cantidad_pasajeros: 2 }),
      ).rejects.toMatchObject(CHECK);
      await reserva(vuelo, cliente);
    });

    it('RESERVADA y VENCIDA exigen fecha_vencimiento', async () => {
      const { vuelo, cliente } = await escenario();
      for (const estado of ['RESERVADA', 'VENCIDA']) {
        await expect(
          reserva(vuelo, cliente, { estado, fecha_vencimiento: null }),
        ).rejects.toMatchObject(CHECK);
        await reserva(vuelo, cliente, { estado });
      }
    });

    it('PAGADA exige fecha_pago y CANCELADA exige fecha_cancelacion', async () => {
      const { vuelo, cliente } = await escenario();
      await expect(
        reserva(vuelo, cliente, { estado: 'PAGADA', fecha_pago: null }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        reserva(vuelo, cliente, {
          estado: 'CANCELADA',
          fecha_cancelacion: null,
        }),
      ).rejects.toMatchObject(CHECK);
      await reserva(vuelo, cliente, { estado: 'PAGADA' });
      await reserva(vuelo, cliente, { estado: 'CANCELADA' });
    });

    it('un carrito no admite dos ítems del mismo vuelo (K1)', async () => {
      const { vuelo, cliente } = await escenario();
      const otroVuelo = (await crearVuelo(ds)).codigo;
      const carrito = await crearCarrito(cliente);
      const item = { estado: 'EN_CARRITO', id_carrito: carrito };
      await reserva(vuelo, cliente, item);
      await expect(reserva(vuelo, cliente, item)).rejects.toMatchObject(UNICO);
      await reserva(otroVuelo, cliente, item);
    });

    // Clarificación 5: formato.
    it('el documento y los teléfonos del viajero respetan su formato', async () => {
      for (const documento of [
        'abc12345',
        'AB-12345',
        'ABCD',
        'A'.repeat(21),
      ]) {
        await expect(viajero({ documento })).rejects.toBeDefined();
      }
      await expect(viajero({ documento: 'ab c12345' })).rejects.toMatchObject(
        CHECK,
      );
      for (const telefono of ['123456', '+1234567890123456', '30012x4567']) {
        await expect(viajero({ telefono })).rejects.toBeDefined();
        await expect(
          viajero({ telefono_contacto: telefono }),
        ).rejects.toBeDefined();
      }
      await viajero({
        documento: 'A'.repeat(20),
        telefono: '1234567',
        telefono_contacto: '+123456789012345',
      });
      await expect(
        viajero({ tipo_documento: 'LICENCIA' }),
      ).rejects.toMatchObject(CHECK);
    });

    it('el vencimiento de la tarjeta es el último día del mes', async () => {
      const cliente = await crearCliente();
      for (const fecha of ['2030-12-30', '2030-12-01', '2030-02-27']) {
        await expect(
          tarjeta(cliente, { fecha_vencimiento: fecha }),
        ).rejects.toMatchObject(CHECK);
      }
      await tarjeta(cliente, { fecha_vencimiento: '2028-02-29' });
      await tarjeta(cliente, { fecha_vencimiento: '2029-02-28' });
      await tarjeta(cliente, { fecha_vencimiento: '2030-04-30' });
    });

    it('saldo, monto y saldo_posterior son enteros', async () => {
      const cliente = await crearCliente();
      await expect(tarjeta(cliente, { saldo: 10.5 })).rejects.toMatchObject(
        CHECK,
      );
      const t = await tarjeta(cliente, { saldo: 10 });
      await expect(
        movimiento({ id_tarjeta: t, monto: 100.5 }),
      ).rejects.toMatchObject(CHECK);
      await expect(
        movimiento({ id_tarjeta: t, saldo_posterior: 100.5 }),
      ).rejects.toMatchObject(CHECK);
      await movimiento({ id_tarjeta: t, monto: 100, saldo_posterior: 110 });
    });
  });
});
