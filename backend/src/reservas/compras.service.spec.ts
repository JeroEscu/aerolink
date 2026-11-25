import { ComprasService } from './compras.service';

/** La lista de compras sin base de datos: dos consultas y el armado de la página. */

const fila = (i: number) => ({
  id_reserva: `r${i}`,
  codigo_reserva: `R00000${i}`,
  codigo_vuelo: 1001,
  salida: new Date('2026-12-01T15:00:00.000Z'),
  origen: 'Pereira',
  zona_origen: 'America/Bogota',
  destino: 'Bogotá',
  clase: 'ECONOMICA',
  pasajeros: 2,
  total: '200000',
  cancelable: true,
  etiqueta: 'PAGADA',
  plazo_solucion: null,
});

function crear(total: string, filas: unknown[]) {
  const query = jest.fn((sql: string, parametros?: unknown[]) => {
    void parametros;
    return Promise.resolve(
      sql.includes('count(*)::text') ? [{ total }] : filas,
    );
  });
  return { servicio: new ComprasService({ query } as never), query };
}

describe('ComprasService.listar', () => {
  it('usa dos consultas sin importar cuántas compras haya (sin N+1)', async () => {
    const { servicio, query } = crear(
      '25',
      Array.from({ length: 10 }, (_, i) => fila(i)),
    );
    const p = await servicio.listar('c1', 1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(p.elementos).toHaveLength(10);
    expect(p).toMatchObject({ total: 25, pagina: 1, tamano: 10 });
  });

  it('solo pide PAGADA de vuelos efectivamente PROGRAMADO, de la más reciente a la más antigua, con parámetros', async () => {
    const { servicio, query } = crear('25', []);
    await servicio.listar('c1', 3);
    const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).toContain(`r.estado = 'PAGADA'`);
    expect(sql).toContain(`v.estado = 'PROGRAMADO' AND v.salida > now()`);
    expect(sql).toContain('r.fecha_creacion DESC, r.id_reserva DESC');
    expect(parametros).toEqual(['c1', 20]);
  });

  it('la consulta calcula `cancelable` con la hora de la base (L2)', async () => {
    const { servicio, query } = crear('1', []);
    await servicio.listar('c1');
    const [sql] = query.mock.calls[1] as [string];
    expect(sql).toContain("v.salida > now() + 1 * interval '1 hour'");
  });

  it('arma la compra con la hora de salida en la zona de la ciudad de origen', async () => {
    const { servicio } = crear('1', [fila(1)]);
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0]).toMatchObject({
      id: 'r1',
      codigo: 'R000001',
      clase: 'ECONOMICA',
      pasajeros: 2,
      total: '200000',
      cancelable: true,
      vuelo: {
        codigo: 1001,
        origen: 'Pereira',
        destino: 'Bogotá',
        salida: { fecha: '01/12/2026', hora: '10:00', zona: 'UTC-5' },
      },
    });
  });
});

describe('ComprasService.listar con pendientes de solución (020)', () => {
  it('F6.1: filtra PAGADA por salir o pendiente vigente y ordena las pendientes primero por plazo', async () => {
    const { servicio, query } = crear('1', []);
    await servicio.listar('c1');
    const [sql] = query.mock.calls[1] as [string];
    const [donde, orden] = sql.split('GROUP BY');
    expect(donde).toContain("v.estado = 'PROGRAMADO' AND v.salida > now()");
    expect(donde).toContain("v.estado = 'CANCELADO'");
    expect(donde).toContain('now() < (v.salida -');
    expect(orden).toContain('DESC');
    expect(orden).toContain('ASC NULLS LAST');
    expect(orden.indexOf('NULLS LAST')).toBeLessThan(
      orden.indexOf('r.fecha_creacion DESC, r.id_reserva DESC'),
    );
    // El contador usa el mismo filtro.
    const [contador] = query.mock.calls[0];
    expect(contador).toContain("v.estado = 'CANCELADO'");
  });

  it('una pendiente trae la etiqueta, el plazo en ISO y no es cancelable', async () => {
    const { servicio } = crear('1', [
      {
        ...fila(1),
        cancelable: false,
        etiqueta: 'ELIGE_SOLUCION',
        plazo_solucion: new Date('2026-12-01T14:00:00.000Z'),
      },
    ]);
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0]).toMatchObject({
      etiqueta: 'ELIGE_SOLUCION',
      plazoSolucion: '2026-12-01T14:00:00.000Z',
      cancelable: false,
    });
  });

  it('una compra normal trae etiqueta PAGADA y plazoSolucion nulo', async () => {
    const { servicio } = crear('1', [fila(1)]);
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0]).toMatchObject({
      etiqueta: 'PAGADA',
      plazoSolucion: null,
    });
  });
});
