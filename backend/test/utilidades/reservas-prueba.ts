import { DataSource } from 'typeorm';
import { Clase } from '../../src/common/enums/clase.enum';
import { EstadoReserva } from '../../src/common/enums/estado-reserva.enum';
import { hoyEnColombia } from '../../src/common/validaciones/fecha-nacimiento';
import { crearReserva } from './fabricas-vuelos';

/** Utilidades de las pruebas de reservas (HU-15 y HU-16). */

let contadorViajero = 0;

/**
 * Fecha de nacimiento de alguien que cumple `anios` años hoy en Colombia
 * (`diasDeMas` > 0 lo hace nacer más tarde: cumplirá los años en esa cantidad
 * de días). Un 29 de febrero se lleva al 28.
 */
export function nacidoHaceAnios(anios: number, diasDeMas = 0): string {
  const [a, m, d] = hoyEnColombia().split('-').map(Number);
  const dia = m === 2 && d === 29 ? 28 : d;
  const base = new Date(Date.UTC(a - anios, m - 1, dia));
  base.setUTCDate(base.getUTCDate() + diasDeMas);
  return base.toISOString().slice(0, 10);
}

/** Cuerpo de un viajero válido con documento único; `cambios` sobrescribe campos. */
export function viajeroValido(
  cambios: Record<string, unknown> = {},
): Record<string, unknown> {
  contadorViajero += 1;
  return {
    tipoDocumento: 'CEDULA_CIUDADANIA',
    documento: String(20000000 + contadorViajero),
    nombres: 'Ana',
    apellidos: 'Pérez',
    fechaNacimiento: '1990-05-20',
    genero: 'FEMENINO',
    telefono: '3001234567',
    correo: `viajero${contadorViajero}@correo.co`,
    nombreContacto: 'Luis Pérez',
    telefonoContacto: '3007654321',
    ...cambios,
  };
}

/**
 * Ocupa `cantidad` cupos de una clase de un vuelo con una reserva PAGADA de
 * otro cliente (un solo INSERT masivo, para no crear cientos de filas a mano).
 */
export async function ocuparCupos(
  ds: DataSource,
  codigoVuelo: number,
  clase: Clase,
  cantidad: number,
  idCliente: string,
): Promise<void> {
  const { id } = await crearReserva(ds, {
    codigoVuelo,
    idCliente,
    estado: EstadoReserva.PAGADA,
    tiquetes: [],
  });
  contadorViajero += 1;
  await ds.query(
    `WITH nuevos AS (
       INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento,
                            genero, telefono, correo, nombre_contacto, telefono_contacto)
       SELECT 'OTRO', 'RELLENO' || $4::text || 'N' || g, 'Relleno', 'Cupo', '1990-05-20',
              'FEMENINO', '3001234567', 'relleno@correo.co', 'Luis Pérez', '3007654321'
       FROM generate_series(1, $1::int) AS g
       RETURNING id_viajero
     )
     INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
     SELECT $2, id_viajero, $3, 100000, 0 FROM nuevos`,
    [cantidad, id, clase, contadorViajero],
  );
}
