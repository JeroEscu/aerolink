import { DataSource } from 'typeorm';
import { Clase } from '../../src/common/enums/clase.enum';
import { EstadoReserva } from '../../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../../src/common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../src/common/enums/tipo-vuelo.enum';
import {
  CAPACIDAD,
  ULTIMA_SILLA_PRIMERA,
} from '../../src/vuelos/constantes-vuelos';
import { crearCuenta, CuentaCreada } from './fabricas';
import {
  crearReserva,
  crearTarjeta,
  crearViajero,
  crearVuelo,
} from './fabricas-vuelos';

/** Utilidades de las pruebas del check-in (HU-23 y HU-24). */

export const HORA_MS = 3_600_000;
export const enHoras = (h: number): Date => new Date(Date.now() + h * HORA_MS);

/** Crea las sillas de un vuelo como al programarlo: 150 o 250, primera primero (M7). */
export async function crearSillasDelVuelo(
  ds: DataSource,
  codigoVuelo: number,
  tipo: TipoVuelo,
): Promise<void> {
  await ds.query(
    `INSERT INTO silla (codigo_vuelo, numero, clase)
     SELECT $1, g, CASE WHEN g <= $3 THEN 'PRIMERA' ELSE 'ECONOMICA' END
     FROM generate_series(1, $2::int) AS g`,
    [codigoVuelo, CAPACIDAD[tipo], ULTIMA_SILLA_PRIMERA[tipo]],
  );
}

export interface ViajeroDePrueba {
  nombres: string;
  apellidos: string;
  documento: string;
}

export const CAMILA: ViajeroDePrueba = {
  nombres: 'Camila',
  apellidos: 'Restrepo',
  documento: '1088000001',
};
export const LAURA: ViajeroDePrueba = {
  nombres: 'Laura',
  apellidos: 'Gómez Ríos',
  documento: '1088000002',
};
export const MATEO: ViajeroDePrueba = {
  nombres: 'Mateo',
  apellidos: 'Suárez',
  documento: '1088000003',
};

export interface OpcionesEscenario {
  /** Horas desde ahora hasta la salida; por defecto 20 (dentro de la ventana nacional). */
  horasParaSalir?: number;
  origen?: string;
  destino?: string;
  clase?: Clase;
  estadoVuelo?: EstadoVuelo;
  estadoReserva?: EstadoReserva;
  viajeros?: ViajeroDePrueba[];
  /** Cuenta del comprador ya creada; si no, se crea una con el documento del primer viajero. */
  cuenta?: CuentaCreada;
  /** Número de silla (1 a 250) ya ocupada por viajero, en el mismo orden; `null` = sin silla. */
  sillas?: (number | null)[];
  /**
   * Registra el PAGO de la compra con una tarjeta nueva del comprador (100.000 por
   * tiquete), para poder cancelarla y reintegrar.
   */
  conPago?: boolean;
}

export interface Escenario {
  cuenta: CuentaCreada;
  codigoVuelo: number;
  tipoVuelo: TipoVuelo;
  salida: Date;
  idReserva: string;
  codigoReserva: string;
  viajeros: ViajeroDePrueba[];
  /** En el orden de `viajeros`. */
  idsTiquete: string[];
  /** Solo con `conPago`. */
  idTarjeta?: string;
}

/**
 * Una compra PAGADA con sus viajeros en un vuelo con sillas. El comprador es una
 * cuenta cuyo documento es el del primer viajero (para el autocompletado, RV7).
 */
export async function crearEscenario(
  ds: DataSource,
  opciones: OpcionesEscenario = {},
): Promise<Escenario> {
  const viajeros = opciones.viajeros ?? [CAMILA, LAURA, MATEO];
  const cuenta =
    opciones.cuenta ?? (await crearCuenta(ds, { dni: viajeros[0].documento }));
  const salida = enHoras(opciones.horasParaSalir ?? 20);
  const vuelo = await crearVuelo(ds, {
    origen: opciones.origen,
    destino: opciones.destino,
    salida,
    estado: opciones.estadoVuelo,
  });
  const tipoVuelo = vuelo.tipo as TipoVuelo;
  await crearSillasDelVuelo(ds, vuelo.codigo, tipoVuelo);
  const clase = opciones.clase ?? Clase.ECONOMICA;
  const idsViajero: string[] = [];
  for (const v of viajeros) {
    idsViajero.push(
      await crearViajero(ds, {
        tipoDocumento: 'CEDULA_CIUDADANIA',
        documento: v.documento,
        nombres: v.nombres,
        apellidos: v.apellidos,
        idCliente: cuenta.id,
      }),
    );
  }
  const idsSilla: (string | undefined)[] = [];
  for (const numero of opciones.sillas ?? []) {
    if (numero === null) {
      idsSilla.push(undefined);
      continue;
    }
    // Con TypeORM 1.1, un UPDATE … RETURNING devuelve [filas, cantidad].
    const [filas]: [{ id_silla: string }[], number] = await ds.query(
      `UPDATE silla SET estado = 'OCUPADA'
       WHERE codigo_vuelo = $1 AND numero = $2 RETURNING id_silla`,
      [vuelo.codigo, numero],
    );
    idsSilla.push(filas[0].id_silla);
  }
  const estadoReserva = opciones.estadoReserva ?? EstadoReserva.PAGADA;
  const idTarjeta = opciones.conPago
    ? await crearTarjeta(ds, cuenta.id, 1_000_000)
    : undefined;
  const reserva = await crearReserva(ds, {
    codigoVuelo: vuelo.codigo,
    idCliente: cuenta.id,
    estado: estadoReserva,
    fechaVencimiento:
      estadoReserva === EstadoReserva.RESERVADA ? enHoras(10) : undefined,
    tiquetes: viajeros.map((_, i) => ({ clase, idSilla: idsSilla[i] })),
    idsViajero,
    idTarjeta,
  });
  return {
    cuenta,
    codigoVuelo: vuelo.codigo,
    tipoVuelo,
    salida,
    idReserva: reserva.id,
    codigoReserva: reserva.codigo,
    viajeros,
    idsTiquete: reserva.idsTiquete,
    idTarjeta,
  };
}

/** Fila de silla de un tiquete (estado y número), o `null` si no tiene. */
export async function sillaDeTiquete(
  ds: DataSource,
  idTiquete: string,
): Promise<{ numero: number; estado: string } | null> {
  const f: { numero: number; estado: string }[] = await ds.query(
    `SELECT s.numero, s.estado FROM tiquete t JOIN silla s ON s.id_silla = t.id_silla
     WHERE t.id_tiquete = $1`,
    [idTiquete],
  );
  return f[0] ?? null;
}

/** Cuenta las sillas OCUPADA de un vuelo. */
export async function sillasOcupadas(
  ds: DataSource,
  codigoVuelo: number,
): Promise<number> {
  const f: { n: string }[] = await ds.query(
    `SELECT count(*)::text AS n FROM silla WHERE codigo_vuelo = $1 AND estado = 'OCUPADA'`,
    [codigoVuelo],
  );
  return Number(f[0].n);
}

/**
 * Invariante de PRU-7: ninguna silla OCUPADA sin tiquete y ningún tiquete con
 * una silla DISPONIBLE. Devuelve la cantidad de infracciones (debe ser 0).
 */
export async function infraccionesDeSillas(ds: DataSource): Promise<number> {
  const f: { n: string }[] = await ds.query(
    `SELECT (
       (SELECT count(*) FROM silla s WHERE s.estado = 'OCUPADA'
          AND NOT EXISTS (SELECT 1 FROM tiquete t WHERE t.id_silla = s.id_silla))
       +
       (SELECT count(*) FROM tiquete t JOIN silla s ON s.id_silla = t.id_silla
          WHERE s.estado = 'DISPONIBLE')
     )::text AS n`,
  );
  return Number(f[0].n);
}

/**
 * Deja a los viajeros indicados (por defecto todos) con silla asignada y el
 * `CHECKIN` CONFIRMADO, por SQL, sin pasar por la API. La silla es la primera
 * DISPONIBLE de su clase. Devuelve los números de silla en el orden de `indices`.
 */
export async function hacerCheckin(
  ds: DataSource,
  e: Escenario,
  indices: number[] = e.idsTiquete.map((_, i) => i),
  opciones: { modalidad?: 'RAPIDO' | 'IDENTIFICADO' } = {},
): Promise<number[]> {
  const modalidad = opciones.modalidad ?? 'IDENTIFICADO';
  const numeros: number[] = [];
  for (const i of indices) {
    const idTiquete = e.idsTiquete[i];
    const actual = await sillaDeTiquete(ds, idTiquete);
    if (actual) {
      numeros.push(actual.numero);
    } else {
      const [filas]: [{ id_silla: string; numero: number }[], number] =
        await ds.query(
          `UPDATE silla SET estado = 'OCUPADA'
         WHERE id_silla = (
           SELECT s.id_silla FROM silla s
           JOIN tiquete t ON t.id_tiquete = $1
           WHERE s.codigo_vuelo = $2 AND s.clase = t.clase AND s.estado = 'DISPONIBLE'
           ORDER BY s.numero LIMIT 1)
         RETURNING id_silla, numero`,
          [idTiquete, e.codigoVuelo],
        );
      await ds.query(`UPDATE tiquete SET id_silla = $2 WHERE id_tiquete = $1`, [
        idTiquete,
        filas[0].id_silla,
      ]);
      numeros.push(filas[0].numero);
    }
    await ds.query(
      `INSERT INTO checkin (id_tiquete, id_cliente, modalidad, codigo_qr, correo_pasabordo)
       VALUES ($1, $2, $3, md5(random()::text || clock_timestamp()::text), $4)`,
      [
        idTiquete,
        modalidad === 'IDENTIFICADO' ? e.cuenta.id : null,
        modalidad,
        `${e.viajeros[i].nombres.toLowerCase()}@correo.co`,
      ],
    );
  }
  return numeros;
}

/**
 * Otra compra PAGADA de un solo viajero (económica, sin silla) en el vuelo de `e`,
 * de un comprador nuevo cuyo documento es el del viajero. Para las pruebas que
 * necesitan varias compras en el mismo vuelo.
 */
export async function agregarCompra(
  ds: DataSource,
  e: Pick<Escenario, 'codigoVuelo' | 'tipoVuelo' | 'salida'>,
  viajero: ViajeroDePrueba,
): Promise<Escenario> {
  const cuenta = await crearCuenta(ds, { dni: viajero.documento });
  const idViajero = await crearViajero(ds, {
    tipoDocumento: 'CEDULA_CIUDADANIA',
    documento: viajero.documento,
    nombres: viajero.nombres,
    apellidos: viajero.apellidos,
    idCliente: cuenta.id,
  });
  const reserva = await crearReserva(ds, {
    codigoVuelo: e.codigoVuelo,
    idCliente: cuenta.id,
    estado: EstadoReserva.PAGADA,
    tiquetes: [{ clase: Clase.ECONOMICA }],
    idsViajero: [idViajero],
  });
  return {
    cuenta,
    codigoVuelo: e.codigoVuelo,
    tipoVuelo: e.tipoVuelo,
    salida: e.salida,
    idReserva: reserva.id,
    codigoReserva: reserva.codigo,
    viajeros: [viajero],
    idsTiquete: reserva.idsTiquete,
  };
}
