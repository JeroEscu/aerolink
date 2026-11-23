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

describe('MisViajesService.detalle de una compra (018)', () => {
  const vuelo = {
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
    promocion: 10,
    costo_economica: '210000',
    costo_primera: '400000',
    precio_economica: '189000',
    precio_primera: '360000',
  };
  const reservaPagada = (porSalir: boolean) => ({
    id_reserva: 'r1',
    codigo_reserva: 'R000001',
    estado: 'PAGADA',
    codigo_vuelo: 1001,
    fecha_creacion: new Date('2026-11-19T10:00:00.000Z'),
    fecha_vencimiento: null,
    fecha_cancelacion: null,
    fecha_pago: new Date('2026-11-19T10:00:00.000Z'),
    vencida: null,
    por_salir: porSalir,
    ahora: new Date('2026-11-20T15:00:00.000Z'),
  });
  const tiquete = {
    id_tiquete: 't1',
    clase: 'ECONOMICA',
    precio: '189000',
    porcentaje_descuento: 10,
    nombres: 'Ana',
    apellidos: 'Pérez',
    tipo_documento: 'CEDULA_CIUDADANIA',
    documento: '123456',
  };

  it('una PAGADA de un vuelo que ya no está por salir responde 404 con el mensaje de «no disponible»', async () => {
    const { servicio } = crear({ 'FROM reserva r': [reservaPagada(false)] });
    const error = (await servicio
      .detalle('c1', 'r1')
      .catch((e: unknown) => e)) as ErrorApi;
    expect(error.estadoHttp).toBe(404);
    expect(error.message).toBe(
      'El detalle de este viaje todavía no está disponible porque el vuelo ya se realizó o fue cancelado. Pronto podrás verlo en el historial de Mis viajes.',
    );
  });

  it('una PAGADA por salir trae costo, fecha de pago, movimientos y no se puede cancelar ni pagar', async () => {
    const { servicio } = crear({
      'JOIN tarjeta_simulada ts': [
        { id_tarjeta: 'k1', tipo: 'DEBITO', ultimos4: '4417' },
      ],
      'WITH RECURSIVE': [
        {
          tipo: 'PAGO',
          monto: '189000',
          fecha: new Date('2026-11-19T10:00:00.000Z'),
          tarjeta_tipo: 'DEBITO',
          numero: '4000000000004417',
        },
      ],
      'FROM reserva r': [reservaPagada(true)],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d).toMatchObject({
      etiqueta: 'PAGADA',
      fechaVencimiento: null,
      fechaPago: '2026-11-19T10:00:00.000Z',
      costoTiquete: '210000',
      precioActualTiquete: null,
      puedePagar: false,
      puedeCancelar: false,
      esCompra: true,
      cancelacionCompra: {
        cancelable: true,
        motivoNoCancelable: null,
        reintegroPrevisto: {
          monto: '189000',
          tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
        },
      },
      movimientos: [
        {
          tipo: 'PAGO',
          monto: '189000',
          tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
        },
      ],
    });
  });

  it('una RESERVADA vigente se puede pagar y trae el precio de hoy', async () => {
    const { servicio, query } = crear({
      'FROM reserva r': [
        {
          ...reservaPagada(true),
          estado: 'RESERVADA',
          fecha_vencimiento: new Date('2026-11-21T10:00:00.000Z'),
          fecha_pago: null,
          vencida: false,
        },
      ],
      'FROM tiquete t': [
        { ...tiquete, precio: '210000', porcentaje_descuento: 0 },
      ],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d).toMatchObject({
      etiqueta: 'RESERVADA',
      puedePagar: true,
      puedeCancelar: true,
      precioActualTiquete: '189000',
      precioTiquete: '210000',
      movimientos: [],
      esCompra: false,
      cancelacionCompra: null,
    });
    // Sin movimientos para una reserva: no consulta la cadena.
    expect(
      query.mock.calls.some(([sql]) => String(sql).includes('WITH RECURSIVE')),
    ).toBe(false);
  });

  it('H1.1: a menos de 1 h de la salida no es cancelable y trae el motivo con la hora del origen', async () => {
    const { servicio, query } = crear({
      'JOIN tarjeta_simulada ts': [],
      'WITH RECURSIVE': [],
      'FROM reserva r': [
        {
          ...reservaPagada(true),
          // 10:00 en Bogotá; la salida del vuelo es a las 10:40.
          ahora: new Date('2026-12-01T15:00:00.000Z'),
        },
      ],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d.cancelacionCompra).toEqual({
      cancelable: false,
      motivoNoCancelable:
        'No puedes cancelar esta compra. Solo se puede cancelar hasta 1 hora antes de la salida y este vuelo sale hoy a las 10:00, en menos de 1 hora.',
      reintegroPrevisto: null,
    });
    // Sin consultar la tarjeta: no hay vista previa del reintegro.
    expect(
      query.mock.calls.some(([sql]) =>
        String(sql).includes('tarjeta_simulada ts'),
      ),
    ).toBe(false);
  });

  it('H1.2: la tarjeta sale de la cadena del PAGO (compra derivada) y el monto es la suma de los tiquetes', async () => {
    const { servicio, query } = crear({
      'JOIN tarjeta_simulada ts': [
        { id_tarjeta: 'k9', tipo: 'CREDITO', ultimos4: '9032' },
      ],
      'WITH RECURSIVE': [],
      'FROM reserva r': [reservaPagada(true)],
      'FROM tiquete t': [
        tiquete,
        { ...tiquete, id_tiquete: 't2', precio: '211000' },
      ],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d.cancelacionCompra?.reintegroPrevisto).toEqual({
      monto: '400000',
      tarjeta: { tipo: 'CREDITO', ultimos4: '9032' },
    });
    const [sql, parametros] = query.mock.calls.find(([s]) =>
      String(s).includes('tarjeta_simulada ts'),
    ) as [string, unknown[]];
    expect(sql).toContain('WITH RECURSIVE cadena');
    expect(parametros).toEqual([['t1', 't2']]);
  });

  it('sin tarjeta hallada, la vista previa no inventa el reintegro', async () => {
    const { servicio } = crear({
      'JOIN tarjeta_simulada ts': [],
      'WITH RECURSIVE': [],
      'FROM reserva r': [reservaPagada(true)],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d.cancelacionCompra).toMatchObject({
      cancelable: true,
      reintegroPrevisto: null,
    });
  });
});
