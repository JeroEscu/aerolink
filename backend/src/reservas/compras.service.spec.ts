import { ComprasService } from './compras.service';

/** La lista de compras sin base de datos: tres consultas y el armado de la página. */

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
  tipo_vuelo: 'NACIONAL',
  estado_vuelo: 'PROGRAMADO',
  // Una hora antes de 2026-12-01 15:00 UTC: faltan más de 24 h para el check-in.
  ahora: new Date('2026-11-27T12:00:00.000Z'),
});

const tiquete = (
  idReserva: string,
  nombres: string,
  silla: number | null,
  hecho: boolean,
) => ({
  id_reserva: idReserva,
  id_tiquete: `t-${nombres}`,
  nombres,
  apellidos: 'Gómez',
  numero_silla: silla,
  hecho,
});

function crear(total: string, filas: unknown[], tiquetes: unknown[] = []) {
  const query = jest.fn((sql: string, parametros?: unknown[]) => {
    void parametros;
    if (sql.includes('count(*)::text')) {
      return Promise.resolve([{ total }]);
    }
    return Promise.resolve(sql.includes('AS numero_silla') ? tiquetes : filas);
  });
  return { servicio: new ComprasService({ query } as never), query };
}

describe('ComprasService.listar', () => {
  it('usa tres consultas sin importar cuántas compras haya (sin N+1)', async () => {
    const { servicio, query } = crear(
      '25',
      Array.from({ length: 10 }, (_, i) => fila(i)),
    );
    const p = await servicio.listar('c1', 1);
    expect(query).toHaveBeenCalledTimes(3);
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

describe('ComprasService.listar: check-in de cada compra (HU-23, CK5)', () => {
  const horas = (h: number) =>
    new Date(Date.parse('2026-12-01T15:00:00.000Z') - h * 3_600_000);

  it('pide los tiquetes de las compras de la página en una sola consulta con parámetros', async () => {
    const { servicio, query } = crear('2', [fila(1), fila(2)]);
    await servicio.listar('c1');
    const [sql, parametros] = query.mock.calls[2] as [string, unknown[]];
    expect(sql).toContain("c.estado = 'CONFIRMADO'");
    expect(sql).toContain('ANY($1)');
    expect(parametros).toEqual([['r1', 'r2']]);
  });

  it('sin compras no consulta los tiquetes', async () => {
    const { servicio, query } = crear('0', []);
    await servicio.listar('c1');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('faltando más de 24 h es NO_HABILITADO con la fecha de apertura en la zona del origen', async () => {
    const { servicio } = crear(
      '1',
      [fila(1)],
      [tiquete('r1', 'Ana', null, false)],
    );
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].checkin).toEqual({
      estado: 'NO_HABILITADO',
      apertura: expect.objectContaining({
        fecha: '30/11/2026',
        hora: '10:00',
        zona: 'UTC-5',
        ciudad: 'Pereira',
      }) as unknown,
      conCheckin: false,
      pasabordos: [],
    });
  });

  it('dentro de la ventana es DISPONIBLE, sin apertura', async () => {
    const { servicio } = crear(
      '1',
      [{ ...fila(1), ahora: horas(20) }],
      [tiquete('r1', 'Ana', null, false), tiquete('r1', 'Luis', null, false)],
    );
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].checkin).toEqual({
      estado: 'DISPONIBLE',
      apertura: null,
      conCheckin: false,
      pasabordos: [],
    });
  });

  it('con check-in parcial sigue DISPONIBLE, con conCheckin y los pasabordos de quienes ya lo hicieron', async () => {
    const { servicio } = crear(
      '1',
      [{ ...fila(1), ahora: horas(20) }],
      [tiquete('r1', 'Ana', 64, true), tiquete('r1', 'Luis', 65, false)],
    );
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].checkin).toEqual({
      estado: 'DISPONIBLE',
      apertura: null,
      conCheckin: true,
      pasabordos: [{ idTiquete: 't-Ana', nombre: 'Ana Gómez', silla: '14C' }],
    });
  });

  it('con todos los viajeros con check-in es COMPLETO', async () => {
    const { servicio } = crear(
      '1',
      [{ ...fila(1), ahora: horas(20) }],
      [tiquete('r1', 'Ana', 64, true), tiquete('r1', 'Luis', 65, true)],
    );
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].checkin.estado).toBe('COMPLETO');
    expect(elementos[0].checkin.pasabordos.map((p) => p.silla)).toEqual([
      '14C',
      '14D',
    ]);
  });

  it('con la ventana cerrada es NO_APLICA (CK5), aunque ya tengan check-in', async () => {
    const { servicio } = crear(
      '1',
      [{ ...fila(1), ahora: horas(0.5) }],
      [tiquete('r1', 'Ana', 64, true), tiquete('r1', 'Luis', 65, true)],
    );
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].checkin.estado).toBe('NO_APLICA');
    expect(elementos[0].checkin.apertura).toBeNull();
  });

  it('una pendiente de solución (vuelo cancelado) es NO_APLICA', async () => {
    const { servicio } = crear(
      '1',
      [
        {
          ...fila(1),
          etiqueta: 'ELIGE_SOLUCION',
          estado_vuelo: 'CANCELADO',
          ahora: horas(20),
        },
      ],
      [tiquete('r1', 'Ana', null, false)],
    );
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].checkin.estado).toBe('NO_APLICA');
  });
});
