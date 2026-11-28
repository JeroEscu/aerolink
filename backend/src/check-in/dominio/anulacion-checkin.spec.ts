import { anularCheckinYLiberarSillas } from './anulacion-checkin';

const R1 = '11111111-1111-4111-8111-111111111111';
const R2 = '11111111-1111-4111-8111-111111111112';

function crear(opciones: { sillas?: string[]; anulados?: string[] } = {}) {
  const consultas: { sql: string; parametros: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros: unknown[]) => {
    const texto = sql.replace(/\s+/g, ' ').trim();
    consultas.push({ sql: texto, parametros });
    if (texto.startsWith('SELECT s.id_silla')) {
      return Promise.resolve(
        (opciones.sillas ?? []).map((id_silla) => ({ id_silla })),
      );
    }
    if (texto.startsWith('UPDATE checkin')) {
      return Promise.resolve([
        (opciones.anulados ?? []).map((id_tiquete) => ({ id_tiquete })),
        (opciones.anulados ?? []).length,
      ]);
    }
    return Promise.resolve([[], 0]);
  });
  return { manager: { query } as never, consultas };
}

describe('anularCheckinYLiberarSillas (CK10, CK11)', () => {
  it('sin reservas no toca la base', async () => {
    const { manager, consultas } = crear();
    await expect(anularCheckinYLiberarSillas(manager, [])).resolves.toEqual([]);
    expect(consultas).toHaveLength(0);
  });

  it('bloquea las sillas en orden de id, anula los check-in y libera las sillas, en ese orden', async () => {
    const { manager, consultas } = crear({
      sillas: ['s1', 's2', 's3'],
      anulados: ['t1', 't2'],
    });
    const anulados = await anularCheckinYLiberarSillas(manager, [R1, R2]);

    expect(anulados).toEqual(['t1', 't2']);
    expect(consultas).toHaveLength(4);
    const [bloqueo, anulacion, liberarSillas, quitarSillas] = consultas;
    expect(bloqueo.sql).toContain('ORDER BY s.id_silla FOR UPDATE OF s');
    expect(bloqueo.parametros).toEqual([[R1, R2]]);
    expect(anulacion.sql).toContain(
      `SET estado = 'ANULADO', fecha_anulacion = now()`,
    );
    expect(anulacion.sql).toContain(`WHERE estado = 'CONFIRMADO'`);
    expect(anulacion.sql).toContain('RETURNING id_tiquete');
    expect(liberarSillas.sql).toContain(`SET estado = 'DISPONIBLE'`);
    expect(liberarSillas.parametros).toEqual([['s1', 's2', 's3']]);
    expect(quitarSillas.sql).toContain('SET id_silla = NULL');
    expect(quitarSillas.parametros).toEqual([[R1, R2]]);
  });

  it('todas las sentencias van parametrizadas, sin ids en el texto', async () => {
    const { manager, consultas } = crear({ sillas: ['s1'] });
    await anularCheckinYLiberarSillas(manager, [R1]);
    for (const c of consultas) {
      expect(c.sql).not.toContain(R1);
      expect(c.sql).not.toContain('s1');
    }
  });

  it('una silla asignada sin check-in confirmado también se libera: devuelve vacío pero libera', async () => {
    const { manager, consultas } = crear({ sillas: ['s9'], anulados: [] });
    await expect(anularCheckinYLiberarSillas(manager, [R1])).resolves.toEqual(
      [],
    );
    expect(
      consultas.map((c) => c.sql.split(' ').slice(0, 2).join(' ')),
    ).toEqual([
      'SELECT s.id_silla',
      'UPDATE checkin',
      'UPDATE silla',
      'UPDATE tiquete',
    ]);
  });

  it('sin sillas asignadas solo anula los check-in', async () => {
    const { manager, consultas } = crear({ sillas: [], anulados: ['t1'] });
    await expect(anularCheckinYLiberarSillas(manager, [R1])).resolves.toEqual([
      't1',
    ]);
    expect(consultas).toHaveLength(2);
  });

  it('una reserva repetida se bloquea una sola vez', async () => {
    const { manager, consultas } = crear();
    await anularCheckinYLiberarSillas(manager, [R1, R1]);
    expect(consultas[0].parametros).toEqual([[R1]]);
  });
});
