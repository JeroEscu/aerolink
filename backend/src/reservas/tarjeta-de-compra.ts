import { EntityManager } from 'typeorm';
import { tarjetaDeTiquetesSql } from '../vuelos/dominio/cadena-reserva';

export interface TarjetaDeCompra {
  idTarjeta: string;
  tipo: 'CREDITO' | 'DEBITO';
  ultimos4: string;
}

/**
 * Tarjeta que recibe el reintegro de una compra (L3, V10): la del PAGO, que se
 * halla siguiendo `id_reserva_origen` con `tarjetaDeTiquetesSql`. Devuelve
 * `null` si los tiquetes no dan exactamente una tarjeta (no debería pasar:
 * todos los tiquetes de una reserva comparten la cadena hasta su PAGO).
 */
export async function tarjetaDeCompra(
  manager: EntityManager,
  idsTiquete: string[],
): Promise<TarjetaDeCompra | null> {
  if (idsTiquete.length === 0) {
    return null;
  }
  const filas: {
    id_tarjeta: string;
    tipo: 'CREDITO' | 'DEBITO';
    ultimos4: string;
  }[] = await manager.query(
    `SELECT DISTINCT x.id_tarjeta, ts.tipo, x.ultimos4
     FROM (${tarjetaDeTiquetesSql()}) x
     JOIN tarjeta_simulada ts ON ts.id_tarjeta = x.id_tarjeta`,
    [idsTiquete],
  );
  if (filas.length !== 1) {
    return null;
  }
  return {
    idTarjeta: filas[0].id_tarjeta,
    tipo: filas[0].tipo,
    ultimos4: filas[0].ultimos4,
  };
}

/**
 * Tarjeta del PAGO de cada tiquete (V10), en una sola consulta, indexada por
 * `id_tiquete`. Los tiquetes sin PAGO en su cadena no aparecen.
 */
export async function tarjetasDeTiquetes(
  manager: EntityManager,
  idsTiquete: string[],
): Promise<Map<string, { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string }>> {
  if (idsTiquete.length === 0) {
    return new Map();
  }
  const filas: {
    id_tiquete: string;
    tipo: 'CREDITO' | 'DEBITO';
    ultimos4: string;
  }[] = await manager.query(
    `SELECT x.id_tiquete, ts.tipo, x.ultimos4
     FROM (${tarjetaDeTiquetesSql()}) x
     JOIN tarjeta_simulada ts ON ts.id_tarjeta = x.id_tarjeta`,
    [idsTiquete],
  );
  return new Map(
    filas.map((f) => [f.id_tiquete, { tipo: f.tipo, ultimos4: f.ultimos4 }]),
  );
}
