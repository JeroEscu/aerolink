import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { RecomendacionesService } from './recomendaciones.service';

/**
 * Transacción simulada: el bloqueo de `cliente` es la primera sentencia y la
 * relectura de `fecha_calculo_recomendacion`, la segunda (plan §5 y §6).
 */
function crear(fecha: Date | null) {
  const query = jest.fn((sql: string): Promise<unknown> => {
    if (sql.includes('fecha_calculo_recomendacion AS fecha')) {
      return Promise.resolve([{ fecha }]);
    }
    return Promise.resolve([]);
  });
  const transaction = jest.fn((trabajo: (m: unknown) => Promise<unknown>) =>
    trabajo({ query }),
  );
  const servicio = new RecomendacionesService(
    { transaction, query } as unknown as DataSource,
    {} as unknown as AlmacenamientoService,
  );
  return { servicio, query };
}

const sentencias = (query: jest.Mock) =>
  query.mock.calls.map((c) => (c as [string])[0]);

describe('RecomendacionesService.calcularParaCliente (RV14)', () => {
  const ahora = new Date('2026-12-01T12:00:00Z');

  it('lo primero que hace es bloquear la fila cliente', async () => {
    const { servicio, query } = crear(null);
    await servicio.calcularParaCliente('c1', {
      forzar: false,
      vista: true,
      ahora,
    });
    expect(sentencias(query)[0]).toContain('FOR NO KEY UPDATE');
  });

  it('con menos de 24 h y sin forzar, sale sin calcular ni cambiar la fecha', async () => {
    const { servicio, query } = crear(new Date('2026-12-01T11:00:00Z'));
    const r = await servicio.calcularParaCliente('c1', {
      forzar: false,
      vista: true,
      ahora,
    });
    expect(r).toEqual({ calculado: false, guardada: false });
    expect(sentencias(query).some((s) => s.startsWith('UPDATE cliente'))).toBe(
      false,
    );
  });

  it('con forzar ignora el periodo y actualiza la fecha', async () => {
    const { servicio, query } = crear(new Date('2026-12-01T11:00:00Z'));
    const r = await servicio.calcularParaCliente('c1', {
      forzar: true,
      vista: true,
      ahora,
    });
    // Sin historial: calcula (actualiza la fecha) pero no guarda nada (RC5).
    expect(r).toEqual({ calculado: true, guardada: false });
    expect(sentencias(query).some((s) => s.startsWith('UPDATE cliente'))).toBe(
      true,
    );
  });

  it('con exactamente 24 h el periodo se cumple', async () => {
    const { servicio } = crear(new Date('2026-11-30T12:00:00Z'));
    const r = await servicio.calcularParaCliente('c1', {
      forzar: false,
      vista: true,
      ahora,
    });
    expect(r.calculado).toBe(true);
  });
});
