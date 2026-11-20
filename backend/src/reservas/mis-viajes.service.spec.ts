import { ErrorApi } from '../common/errores/error-api';
import { MisViajesService } from './mis-viajes.service';

/** Consultas de «Mis viajes» sin base de datos: cuántas hacen y cómo arman la respuesta. */

const fila = (i: number) => ({
  id_reserva: `r${i}`,
  codigo_reserva: `R00000${i}`,
  codigo_vuelo: 1001,
  salida: new Date('2026-12-01T15:00:00.000Z'),
  origen: 'Pereira',
  zona_origen: 'America/Bogota',
  destino: 'Bogotá',
  fecha_vencimiento: new Date('2026-11-20T23:00:00.000Z'),
  clase: 'ECONOMICA',
  pasajeros: 2,
  total: '200000',
  ahora: new Date('2026-11-20T15:00:00.000Z'),
});

function crear(respuestas: Record<string, unknown>) {
  const query = jest.fn((sql: string, parametros?: unknown[]) => {
    void parametros;
    const clave = Object.keys(respuestas).find((k) => sql.includes(k));
    return Promise.resolve(clave ? respuestas[clave] : []);
  });
  const servicio = new MisViajesService({ query, manager: { query } } as never);
  return { servicio, query };
}

describe('MisViajesService.listar', () => {
  it('usa dos consultas sin importar cuántas reservas haya (sin N+1)', async () => {
    const filas = Array.from({ length: 10 }, (_, i) => fila(i));
    const { servicio, query } = crear({
      'count(*)::text': [{ total: '25' }],
      'GROUP BY': filas,
    });
    const p = await servicio.listar('c1', 1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(p.elementos).toHaveLength(10);
    expect(p).toMatchObject({ total: 25, pagina: 1, tamano: 10 });
  });

  it('calcula el desplazamiento de la página', async () => {
    const { servicio, query } = crear({ 'count(*)::text': [{ total: '25' }] });
    await servicio.listar('c1', 3);
    const [, parametros] = query.mock.calls[1];
    expect(parametros).toEqual(['c1', 20]);
  });

  it('venceHoy compara los días de Colombia del plazo y de ahora', async () => {
    const { servicio } = crear({
      'count(*)::text': [{ total: '1' }],
      'GROUP BY': [fila(1)],
    });
    // 23:00 UTC del 20 es las 18:00 del 20 en Colombia; ahora es el 20 a las 10:00.
    const { elementos } = await servicio.listar('c1');
    expect(elementos[0].venceHoy).toBe(true);
    expect(elementos[0].vuelo.salida).toMatchObject({
      fecha: '01/12/2026',
      hora: '10:00',
      zona: 'UTC-5',
    });
  });
});

describe('MisViajesService.detalle', () => {
  it('lanza 404 NO_ENCONTRADO si la reserva no es del cliente o no es visible', async () => {
    const { servicio } = crear({});
    const error = (await servicio
      .detalle('c1', 'r1')
      .catch((e: unknown) => e)) as ErrorApi;
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error.estadoHttp).toBe(404);
    expect(error.codigo).toBe('NO_ENCONTRADO');
  });

  it('una RESERVADA con el plazo vencido se etiqueta VENCIDA y no se puede cancelar', async () => {
    const { servicio } = crear({
      'FROM reserva r': [
        {
          id_reserva: 'r1',
          codigo_reserva: 'R000001',
          estado: 'RESERVADA',
          codigo_vuelo: 1001,
          fecha_creacion: new Date('2026-11-19T10:00:00.000Z'),
          fecha_vencimiento: new Date('2026-11-20T10:00:00.000Z'),
          fecha_cancelacion: null,
          vencida: true,
        },
      ],
      'FROM tiquete t': [
        {
          clase: 'PRIMERA',
          precio: '400000',
          porcentaje_descuento: 0,
          nombres: 'Ana',
          apellidos: 'Pérez',
          tipo_documento: 'CEDULA_CIUDADANIA',
          documento: '123456',
        },
      ],
      'FROM vuelo v': [
        {
          codigo_vuelo: 1001,
          tipo: 'NACIONAL',
          estado: 'PROGRAMADO',
          salida: new Date('2026-12-01T15:00:00.000Z'),
          llegada: new Date('2026-12-01T16:00:00.000Z'),
          duracion_minutos: 60,
          origen: 'Pereira',
          zona_origen: 'America/Bogota',
          destino: 'Bogotá',
          zona_destino: 'America/Bogota',
          promocion: null,
          precio_economica: '100000',
          precio_primera: '400000',
        },
      ],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d).toMatchObject({
      etiqueta: 'VENCIDA',
      puedeCancelar: false,
      clase: 'PRIMERA',
      total: '400000',
    });
  });
});
