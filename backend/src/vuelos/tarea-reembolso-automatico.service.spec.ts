import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CorreoService } from '../correo/correo.service';
import { TareaReembolsoAutomaticoService } from './tarea-reembolso-automatico.service';

const AHORA = new Date('2026-06-10T14:30:00Z');
const ID1 = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
const ID_CLIENTE = '00000000-0000-4000-8000-0000000000c1';
const T1 = '00000000-0000-4000-8000-0000000000a1';
const V1 = '00000000-0000-4000-8000-0000000000b1';
const TARJETA = '00000000-0000-4000-8000-0000000000d1';

interface Opciones {
  /** Reservas que devuelve la búsqueda, por tanda. */
  tandas?: string[][];
  /** Ids cuya relectura ya no es pendiente. */
  resueltas?: string[];
  /** Ids cuya transacción falla. */
  fallan?: string[];
  falloBusqueda?: boolean;
}

function crear(o: Opciones = {}) {
  const sentencias: { sql: string; parametros: unknown[] }[] = [];
  const tandas = [...(o.tandas ?? [[]])];
  const dataSource = {
    query: jest.fn((sql: string, parametros: unknown[]) => {
      sentencias.push({ sql, parametros });
      if (o.falloBusqueda) {
        return Promise.reject(new Error('se cayó 12345678'));
      }
      return Promise.resolve(
        (tandas.shift() ?? []).map((id) => ({ id_reserva: id })),
      );
    }),
    transaction: jest.fn((fn: (m: unknown) => Promise<unknown>) => {
      let actual = '';
      const query = jest.fn((sql: string, parametros: unknown[] = []) => {
        sentencias.push({ sql, parametros });
        if (sql.startsWith('SELECT id_reserva FROM reserva')) {
          actual = (parametros[0] as string[])[0];
          if (o.fallan?.includes(actual)) {
            return Promise.reject(new Error('fallo en la base'));
          }
          return Promise.resolve([{ id_reserva: actual }]);
        }
        if (sql.startsWith('SELECT 1')) {
          return Promise.resolve(o.resueltas?.includes(actual) ? [] : [{}]);
        }
        if (sql.includes('JOIN usuario u')) {
          return Promise.resolve([
            {
              id_reserva: actual,
              codigo_reserva: 'R000500',
              id_cliente: ID_CLIENTE,
              comprador_nombres: 'Camila',
              comprador_apellidos: 'Ríos',
              id_tiquete: T1,
              clase: 'ECONOMICA',
              precio_pagado: '100000',
              porcentaje_descuento: 0,
              id_viajero: V1,
              clave_documento: 'c',
              nombres: 'Ana',
              apellidos: 'Pérez',
              fecha_nacimiento: '1990-01-01',
            },
          ]);
        }
        if (sql.includes('WITH RECURSIVE')) {
          return Promise.resolve([
            {
              id_tiquete: T1,
              id_tarjeta: TARJETA,
              tipo: 'DEBITO',
              ultimos4: '4417',
            },
          ]);
        }
        if (
          sql.includes('FROM tarjeta_simulada') &&
          sql.includes('FOR UPDATE')
        ) {
          return Promise.resolve([{ id_tarjeta: TARJETA, saldo: '0' }]);
        }
        if (sql.includes('FROM usuario')) {
          return Promise.resolve([{ correo: 'camila@correo.co' }]);
        }
        if (sql.includes('o.nombre')) {
          return Promise.resolve([
            {
              codigo_vuelo: 1020,
              salida: new Date('2026-06-10T15:00:00Z'),
              origen: 'Bogotá',
              zona_origen: 'America/Bogota',
              destino: 'Medellín',
            },
          ]);
        }
        if (sql.includes('FROM noticia')) {
          return Promise.resolve([
            { contenido: 'a → b\nSale\nMotivo: Huelga o paro del personal' },
          ]);
        }
        if (sql.includes('FROM viajero')) {
          return Promise.resolve([{ id_viajero: V1, correo: 'ana@correo.co' }]);
        }
        return Promise.resolve([]);
      });
      return fn({ query });
    }),
  };
  const correo = { enviar: jest.fn() };
  const servicio = new TareaReembolsoAutomaticoService(
    dataSource as unknown as DataSource,
    correo as unknown as CorreoService,
  );
  return { servicio, dataSource, correo, sentencias };
}

describe('TareaReembolsoAutomaticoService (E7)', () => {
  let error: jest.SpyInstance;
  beforeEach(() => {
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('sin pendientes vencidas devuelve 0 y no abre transacciones', async () => {
    const { servicio, dataSource } = crear();
    await expect(servicio.reembolsarVencidas(AHORA)).resolves.toBe(0);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('busca con la hora recibida y reembolsa cada reserva en su propia transacción, con correo automático', async () => {
    const { servicio, dataSource, correo, sentencias } = crear({
      tandas: [[ID1, ID2]],
    });
    await expect(servicio.reembolsarVencidas(AHORA)).resolves.toBe(2);
    expect(dataSource.transaction).toHaveBeenCalledTimes(2);
    expect(sentencias[0].parametros[0]).toBe(AHORA);
    expect(sentencias[0].sql).toContain('$1::timestamptz >=');
    // Por reserva: el comprador y el viajero con otro correo.
    expect(correo.enviar).toHaveBeenCalledTimes(4);
    const primero = (correo.enviar.mock.calls[0] as [{ html: string }])[0];
    expect(primero.html).toContain('No se eligió una solución a tiempo');
    expect(primero.html).toContain('•••• 4417');
  });

  it('bloquea la reserva y relee antes de reembolsar; las tarjetas se bloquean antes de los INSERT; no bloquea vuelos', async () => {
    const { servicio, sentencias } = crear({ tandas: [[ID1]] });
    await servicio.reembolsarVencidas(AHORA);
    const pos = (t: string) => sentencias.findIndex((s) => s.sql.includes(t));
    const insert = pos('INSERT INTO resolucion_afectacion');
    const relectura = sentencias.findIndex((s) => s.sql.startsWith('SELECT 1'));
    expect(pos('SELECT id_reserva FROM reserva')).toBeLessThan(relectura);
    expect(relectura).toBeLessThan(insert);
    expect(pos('FROM tarjeta_simulada')).toBeLessThan(insert);
    expect(sentencias[insert].parametros.slice(0, 2)).toEqual([
      'REINTEGRAR',
      true,
    ]);
    expect(
      sentencias.some(
        (s) => s.sql.includes('FROM vuelo') && s.sql.includes('FOR UPDATE'),
      ),
    ).toBe(false);
  });

  it('una reserva que ya no es pendiente tras el bloqueo se salta: no reembolsa, no cuenta y no envía correo', async () => {
    const { servicio, correo, sentencias } = crear({
      tandas: [[ID1]],
      resueltas: [ID1],
    });
    await expect(servicio.reembolsarVencidas(AHORA)).resolves.toBe(0);
    expect(sentencias.some((s) => s.sql.includes('INSERT'))).toBe(false);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('un fallo en una reserva no afecta a las demás y se registra sin datos', async () => {
    const { servicio } = crear({ tandas: [[ID1, ID2]], fallan: [ID1] });
    await expect(servicio.reembolsarVencidas(AHORA)).resolves.toBe(1);
    expect(error).toHaveBeenCalledWith(
      'No se pudo reembolsar una reserva vencida.',
    );
    const texto = JSON.stringify(error.mock.calls);
    expect(texto).not.toContain(ID1);
    expect(texto).not.toContain('fallo en la base');
  });

  it('nunca lanza, tampoco si falla la búsqueda', async () => {
    const { servicio } = crear({ falloBusqueda: true });
    await expect(servicio.reembolsarVencidas(AHORA)).resolves.toBe(0);
    expect(JSON.stringify(error.mock.calls)).not.toContain('12345678');
  });

  it('un fallo del envío de correo no deshace el reembolso ni lanza', async () => {
    const { servicio, correo } = crear({ tandas: [[ID1]] });
    correo.enviar.mockImplementation(() => {
      throw new Error('proveedor caído');
    });
    await expect(servicio.reembolsarVencidas(AHORA)).resolves.toBe(1);
  });

  it('con 100 pendientes en la tanda sigue con un cursor por id', async () => {
    const tanda1 = Array.from(
      { length: 100 },
      (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    );
    const { servicio, dataSource } = crear({ tandas: [tanda1, [ID2]] });
    await servicio.reembolsarVencidas(AHORA);
    const busquedas = dataSource.query.mock.calls as [string, unknown[]][];
    expect(busquedas).toHaveLength(2);
    expect(busquedas[1][1][1]).toBe(tanda1[99]);
  });
});
