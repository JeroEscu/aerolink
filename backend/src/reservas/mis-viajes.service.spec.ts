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

  it('H2.4: una PAGADA de un vuelo ya realizado se ve como REALIZADA, sin acciones y con movimientos', async () => {
    const { servicio, query } = crear({
      'WITH RECURSIVE': [
        {
          id_reserva: 'r1',
          tipo: 'PAGO',
          monto: '189000',
          fecha: new Date('2026-11-19T10:00:00.000Z'),
          tarjeta_tipo: 'DEBITO',
          numero: '4000000000004417',
        },
      ],
      'FROM reserva r': [reservaPagada(false)],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [{ ...vuelo, estado: 'REALIZADO' }],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d).toMatchObject({
      etiqueta: 'REALIZADA',
      esCompra: true,
      puedeCancelar: false,
      puedePagar: false,
      cancelacionCompra: null,
      cancelacionCliente: null,
      cancelacionAerolinea: null,
      origen: null,
      movimientos: [{ tipo: 'PAGO', monto: '189000' }],
    });
    // Los movimientos no exponen la reserva a la que pertenecen.
    expect(Object.keys(d.movimientos[0])).not.toContain('idReserva');
    // Un vuelo realizado no consulta la noticia.
    expect(
      query.mock.calls.some(([sql]) => String(sql).includes('FROM noticia')),
    ).toBe(false);
  });

  it('un PROGRAMADO cuya salida ya pasó (V4) también es REALIZADA', async () => {
    const { servicio } = crear({
      'WITH RECURSIVE': [],
      'FROM reserva r': [reservaPagada(false)],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [vuelo],
    });
    expect((await servicio.detalle('c1', 'r1')).etiqueta).toBe('REALIZADA');
  });

  it('H2.5: una PAGADA de un vuelo CANCELADO trae el motivo y una solución por viajero, sin N+1', async () => {
    const ra = (id: string, viajero: string, extra: object) => ({
      ...tiquete,
      id_tiquete: id,
      id_viajero: viajero,
      nombres: id === 't1' ? 'Ana' : 'Luis',
      res_fecha: new Date('2026-11-20T09:00:00.000Z'),
      res_monto: null,
      res_vuelo_nuevo: null,
      ...extra,
    });
    const { servicio, query } = crear({
      'FROM noticia n': [
        {
          contenido:
            'Cali → Cartagena\nSale el 01/12/2026 a las 10:00 · Pereira, UTC-5\nMotivo: Tormenta\nsobre la pista',
          de_fuerza_mayor: false,
        },
      ],
      'JOIN tarjeta_simulada ts': [
        { id_tiquete: 't1', tipo: 'DEBITO', ultimos4: '4417' },
      ],
      'FROM reserva d': [
        {
          id_reserva: 'r2',
          codigo_reserva: 'R000124',
          codigo_vuelo: 1015,
          id_viajero: 'v2',
        },
      ],
      'WITH RECURSIVE': [],
      'FROM reserva r': [reservaPagada(false)],
      'FROM tiquete t': [
        ra('t1', 'v1', { res_tipo: 'REINTEGRAR', res_monto: '189000' }),
        ra('t2', 'v2', { res_tipo: 'REUBICAR', res_vuelo_nuevo: 1015 }),
      ],
      'FROM vuelo v': [
        { ...vuelo, estado: 'CANCELADO' },
        { ...vuelo, codigo_vuelo: 1015, origen: 'Cali', destino: 'Cartagena' },
      ],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d.etiqueta).toBe('CANCELADA_AEROLINEA');
    expect(d.cancelacionAerolinea).toEqual({
      motivo: 'Tormenta\nsobre la pista',
    });
    expect(d.viajeros[0].solucion).toEqual({
      tipo: 'REINTEGRAR',
      fecha: '2026-11-20T09:00:00.000Z',
      monto: '189000',
      tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      vueloNuevo: null,
      compraNueva: null,
    });
    expect(d.viajeros[1].solucion).toMatchObject({
      tipo: 'REUBICAR',
      monto: null,
      tarjeta: null,
      vueloNuevo: { codigo: 1015, origen: 'Cali', destino: 'Cartagena' },
      compraNueva: { id: 'r2', codigo: 'R000124' },
    });
    // Reserva, tiquetes, vuelos, movimientos, tarjetas, derivadas y noticia: 7
    // consultas fijas, sin importar cuántos viajeros haya.
    expect(query).toHaveBeenCalledTimes(7);
  });

  it('una reubicación sin compra nueva hallada deja compraNueva en null', async () => {
    const { servicio } = crear({
      'FROM reserva d': [],
      'WITH RECURSIVE': [],
      'FROM reserva r': [reservaPagada(false)],
      'FROM tiquete t': [
        {
          ...tiquete,
          res_tipo: 'REPROGRAMAR',
          res_fecha: new Date('2026-11-20T09:00:00.000Z'),
          res_vuelo_nuevo: 1015,
        },
      ],
      'FROM vuelo v': [
        { ...vuelo, estado: 'CANCELADO' },
        { ...vuelo, codigo_vuelo: 1015 },
      ],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d.viajeros[0].solucion).toMatchObject({
      tipo: 'REPROGRAMAR',
      compraNueva: null,
    });
  });

  it('H2.4: una compra CANCELADA por el cliente trae su propio REINTEGRO y el PAGO de origen, sin el REINTEGRO de otra reserva de la cadena', async () => {
    const mov = (id: string, tipo: string, monto: string) => ({
      id_reserva: id,
      tipo,
      monto,
      fecha: new Date('2026-11-21T10:00:00.000Z'),
      tarjeta_tipo: 'DEBITO',
      numero: '4000000000004417',
    });
    const { servicio } = crear({
      'WITH RECURSIVE': [
        mov('r0', 'PAGO', '400000'),
        mov('r1', 'REINTEGRO', '189000'),
      ],
      'FROM reserva r': [
        {
          ...reservaPagada(true),
          estado: 'CANCELADA',
          fecha_cancelacion: new Date('2026-11-21T10:00:00.000Z'),
          id_reserva_origen: 'r0',
          codigo_origen: 'R000100',
        },
      ],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d).toMatchObject({
      etiqueta: 'CANCELADA',
      esCompra: true,
      puedeCancelar: false,
      cancelacionCompra: null,
      cancelacionAerolinea: null,
      origen: { id: 'r0', codigo: 'R000100' },
      cancelacionCliente: {
        fecha: '2026-11-21T10:00:00.000Z',
        monto: '189000',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      },
    });
    expect(d.movimientos.map((m) => m.tipo)).toEqual(['PAGO', 'REINTEGRO']);
  });

  it('H2.7: una reserva sin pagar cancelada por V11 trae el motivo; la que canceló el cliente, no', async () => {
    const reserva = {
      ...reservaPagada(false),
      estado: 'CANCELADA',
      fecha_pago: null,
      fecha_cancelacion: new Date('2026-11-20T09:00:00.000Z'),
    };
    const noticia = (deFuerzaMayor: boolean) => ({
      'FROM noticia n': [
        {
          contenido: 'Cali → Cartagena\nSale el x\nMotivo: Tormenta',
          de_fuerza_mayor: deFuerzaMayor,
        },
      ],
      'FROM reserva r': [reserva],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [{ ...vuelo, estado: 'CANCELADO' }],
    });
    const v11 = await crear(noticia(true)).servicio.detalle('c1', 'r1');
    expect(v11).toMatchObject({
      etiqueta: 'CANCELADA',
      esCompra: false,
      movimientos: [],
      cancelacionCliente: null,
      cancelacionAerolinea: { motivo: 'Tormenta' },
    });
    const cliente = await crear(noticia(false)).servicio.detalle('c1', 'r1');
    expect(cliente.cancelacionAerolinea).toBeNull();
  });

  it('una reserva VENCIDA o RESERVADA de un vuelo vivo no consulta la noticia', async () => {
    const { servicio, query } = crear({
      'FROM reserva r': [
        { ...reservaPagada(true), estado: 'VENCIDA', fecha_pago: null },
      ],
      'FROM tiquete t': [tiquete],
      'FROM vuelo v': [vuelo],
    });
    const d = await servicio.detalle('c1', 'r1');
    expect(d.etiqueta).toBe('VENCIDA');
    expect(query).toHaveBeenCalledTimes(3);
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
        'Solo se puede cancelar hasta 1 hora antes de la salida. El vuelo sale hoy a las 10:00, en menos de 1 hora.',
      reintegroPrevisto: null,
      conCheckin: false,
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

describe('MisViajesService.listarHistorial (019)', () => {
  const entrada = (i: number, etiqueta: string) => ({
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
    etiqueta,
  });

  it('usa dos consultas sin importar cuántas entradas haya y da la etiqueta de cada una', async () => {
    const etiquetas = [
      'VENCIDA',
      'CANCELADA',
      'REALIZADA',
      'CANCELADA_AEROLINEA',
    ];
    const { servicio, query } = crear({
      'count(*)::text': [{ total: '27' }],
      'GROUP BY': Array.from({ length: 10 }, (_, i) =>
        entrada(i, etiquetas[i % 4]),
      ),
    });
    const p = await servicio.listarHistorial('c1', 1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(p).toMatchObject({ total: 27, pagina: 1, tamano: 10 });
    expect(p.elementos.map((e) => e.etiqueta).slice(0, 4)).toEqual(etiquetas);
    expect(p.elementos[0]).toEqual({
      id: 'r0',
      codigo: 'R000000',
      etiqueta: 'VENCIDA',
      vuelo: {
        codigo: 1001,
        origen: 'Pereira',
        destino: 'Bogotá',
        salida: expect.objectContaining({
          fecha: '01/12/2026',
          hora: '10:00',
        }) as unknown,
      },
      clase: 'ECONOMICA',
      pasajeros: 2,
      total: '200000',
    });
  });

  it('calcula el desplazamiento de la página y ordena por creación descendente', async () => {
    const { servicio, query } = crear({ 'count(*)::text': [{ total: '27' }] });
    await servicio.listarHistorial('c1', 3);
    const [sql, parametros] = query.mock.calls[1];
    expect(parametros).toEqual(['c1', 20]);
    expect(sql).toContain('ORDER BY r.fecha_creacion DESC, r.id_reserva DESC');
  });

  it('una página fuera de rango trae elementos vacío con el total', async () => {
    const { servicio } = crear({ 'count(*)::text': [{ total: '27' }] });
    expect(await servicio.listarHistorial('c1', 9)).toMatchObject({
      elementos: [],
      total: 27,
      pagina: 9,
    });
  });
});

describe('MisViajesService.detalle de fuerza mayor elegida por el cliente (020)', () => {
  const vuelo = {
    codigo_vuelo: 1001,
    tipo: 'NACIONAL',
    estado: 'CANCELADO',
    salida: new Date('2026-12-01T15:00:00.000Z'),
    llegada: new Date('2026-12-01T16:00:00.000Z'),
    duracion_minutos: 60,
    origen: 'Pereira',
    zona_origen: 'America/Bogota',
    destino: 'Bogotá',
    zona_destino: 'America/Bogota',
    promocion: null,
    costo_economica: '100000',
    costo_primera: '400000',
    precio_economica: '100000',
    precio_primera: '400000',
  };
  // El plazo de un vuelo nacional es la salida menos 1 h: 14:00 UTC.
  const reserva = (ahora: string) => ({
    id_reserva: 'r1',
    codigo_reserva: 'R000001',
    estado: 'PAGADA',
    codigo_vuelo: 1001,
    fecha_creacion: new Date('2026-11-19T10:00:00.000Z'),
    fecha_vencimiento: null,
    fecha_cancelacion: null,
    fecha_pago: new Date('2026-11-19T10:00:00.000Z'),
    vencida: null,
    por_salir: false,
    ahora: new Date(ahora),
  });
  const tiquete = (id: string, extra: object = {}) => ({
    id_tiquete: id,
    id_viajero: `v-${id}`,
    clase: 'ECONOMICA',
    precio: '100000',
    porcentaje_descuento: 0,
    nombres: 'Ana',
    apellidos: 'Pérez',
    tipo_documento: 'CEDULA_CIUDADANIA',
    documento: '123456',
    res_tipo: null,
    res_fecha: null,
    res_monto: null,
    res_vuelo_nuevo: null,
    res_automatica: null,
    res_sin_ventana: null,
    ...extra,
  });
  const reintegrado = (id: string, extra: object = {}) =>
    tiquete(id, {
      res_tipo: 'REINTEGRAR',
      res_fecha: new Date('2026-12-01T14:05:00.000Z'),
      res_monto: '100000',
      res_automatica: true,
      res_sin_ventana: false,
      ...extra,
    });
  const noticia = [
    {
      contenido: 'Pereira → Bogotá\nSale el 01/12/2026\nMotivo: Huelga',
      de_fuerza_mayor: false,
    },
  ];
  const tarjeta = [{ id_tarjeta: 'k1', tipo: 'DEBITO', ultimos4: '4417' }];

  function armar(ahora: string, tiquetes: object[]) {
    return crear({
      'FROM noticia n': noticia,
      'JOIN tarjeta_simulada ts': tarjeta,
      'WITH RECURSIVE': [],
      'FROM reserva r': [reserva(ahora)],
      'FROM tiquete t': tiquetes,
      'FROM vuelo v': [vuelo],
    });
  }

  it('F6.2: pendiente con plazo vigente es ELIGE_SOLUCION con plazo y motivo, sin acciones de la 019', async () => {
    const { servicio } = armar('2026-11-30T10:00:00.000Z', [
      tiquete('t1'),
      tiquete('t2'),
    ]);
    const d = await servicio.detalle('c1', 'r1');
    expect(d).toMatchObject({
      etiqueta: 'ELIGE_SOLUCION',
      solucion: { plazo: '2026-12-01T14:00:00.000Z', puedeElegir: true },
      reembolsoAutomatico: null,
      cancelacionAerolinea: { motivo: 'Huelga' },
      cancelacionCompra: null,
      puedeCancelar: false,
    });
  });

  it('F6.5: pendiente con plazo vencido es REEMBOLSADA_AUTOMATICAMENTE EN_PROCESO, sin fecha ni elegir', async () => {
    const { servicio } = armar('2026-12-01T14:00:00.000Z', [
      tiquete('t1'),
      tiquete('t2'),
    ]);
    const d = await servicio.detalle('c1', 'r1');
    expect(d.etiqueta).toBe('REEMBOLSADA_AUTOMATICAMENTE');
    expect(d.solucion).toBeNull();
    expect(d.reembolsoAutomatico).toEqual({
      tipo: 'EN_PROCESO',
      monto: '200000',
      tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      fecha: null,
    });
    expect(d.cancelacionAerolinea).toEqual({ motivo: 'Huelga' });
  });

  it('una pendiente un milisegundo antes del plazo todavía se puede elegir', async () => {
    const { servicio } = armar('2026-12-01T13:59:59.999Z', [tiquete('t1')]);
    expect((await servicio.detalle('c1', 'r1')).etiqueta).toBe(
      'ELIGE_SOLUCION',
    );
  });

  it('F6.4: reembolsada por la tarea es VENCIDO con el monto, la tarjeta y la fecha de la resolución', async () => {
    const { servicio } = armar('2026-12-01T15:00:00.000Z', [
      reintegrado('t1'),
      reintegrado('t2'),
    ]);
    const d = await servicio.detalle('c1', 'r1');
    expect(d.etiqueta).toBe('REEMBOLSADA_AUTOMATICAMENTE');
    expect(d.reembolsoAutomatico).toEqual({
      tipo: 'VENCIDO',
      monto: '200000',
      tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      fecha: '2026-12-01T14:05:00.000Z',
    });
  });

  it('F6.4: reembolsada al cancelar sin ventana (fecha igual a la noticia) es SIN_VENTANA', async () => {
    const { servicio } = armar('2026-12-01T15:00:00.000Z', [
      reintegrado('t1', { res_sin_ventana: true }),
    ]);
    const d = await servicio.detalle('c1', 'r1');
    expect(d.reembolsoAutomatico).toMatchObject({
      tipo: 'SIN_VENTANA',
      monto: '100000',
    });
  });

  it('una reserva resuelta por el comprador sigue CANCELADA_AEROLINEA, sin nota automática', async () => {
    const { servicio } = armar('2026-12-01T15:00:00.000Z', [
      reintegrado('t1', { res_automatica: false }),
    ]);
    const d = await servicio.detalle('c1', 'r1');
    expect(d.etiqueta).toBe('CANCELADA_AEROLINEA');
    expect(d.solucion).toBeNull();
    expect(d.reembolsoAutomatico).toBeNull();
  });
});

describe('MisViajesService.detalle: check-in por viajero (HU-23)', () => {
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
    promocion: null,
    costo_economica: '210000',
    costo_primera: '400000',
    precio_economica: '210000',
    precio_primera: '400000',
  };
  const reserva = (estado: string, porSalir: boolean) => ({
    id_reserva: 'r1',
    codigo_reserva: 'R000001',
    estado,
    codigo_vuelo: 1001,
    fecha_creacion: new Date('2026-11-19T10:00:00.000Z'),
    fecha_vencimiento: null,
    fecha_cancelacion: estado === 'CANCELADA' ? new Date() : null,
    fecha_pago: new Date('2026-11-19T10:00:00.000Z'),
    vencida: null,
    por_salir: porSalir,
    ahora: new Date('2026-11-30T15:00:00.000Z'),
  });
  const tiquete = (
    id: string,
    nombres: string,
    numeroSilla: number | null,
    hecho: boolean,
  ) => ({
    id_tiquete: id,
    id_viajero: `v-${id}`,
    clase: 'ECONOMICA',
    precio: '210000',
    porcentaje_descuento: 0,
    nombres,
    apellidos: 'Gómez',
    tipo_documento: 'CEDULA_CIUDADANIA',
    documento: '123456',
    numero_silla: numeroSilla,
    checkin_hecho: hecho,
  });
  const detalle = (
    estadoReserva: string,
    porSalir: boolean,
    tiquetes: unknown[],
    estadoVuelo = 'PROGRAMADO',
  ) => {
    const { servicio, query } = crear({
      'WITH RECURSIVE': [],
      'FROM reserva r': [reserva(estadoReserva, porSalir)],
      'FROM tiquete t': tiquetes,
      'FROM vuelo v': [{ ...vuelo, estado: estadoVuelo }],
    });
    return { promesa: servicio.detalle('c1', 'r1'), query };
  };

  it('trae idTiquete, la silla en fila y letra y el check-in de cada viajero de una compra vigente', async () => {
    const { promesa } = detalle('PAGADA', true, [
      tiquete('t1', 'Ana', 64, true),
      tiquete('t2', 'Luis', 65, false),
      tiquete('t3', 'Mateo', null, false),
    ]);
    const d = await promesa;
    expect(d.etiqueta).toBe('PAGADA');
    expect(d.viajeros.map((v) => [v.idTiquete, v.silla, v.checkin])).toEqual([
      ['t1', '14C', 'CONFIRMADO'],
      ['t2', '14D', 'PENDIENTE'],
      ['t3', null, 'PENDIENTE'],
    ]);
  });

  it('el check-in del viajero es nulo si la compra no está vigente (cancelada o realizada)', async () => {
    const cancelada = await detalle('CANCELADA', true, [
      tiquete('t1', 'Ana', null, false),
    ]).promesa;
    expect(cancelada.viajeros[0].checkin).toBeNull();
    const realizada = await detalle(
      'PAGADA',
      false,
      [tiquete('t1', 'Ana', 64, true)],
      'REALIZADO',
    ).promesa;
    expect(realizada.etiqueta).toBe('REALIZADA');
    expect(realizada.viajeros[0]).toMatchObject({
      checkin: null,
      silla: '14C',
    });
  });

  it('la vista previa de cancelar avisa con conCheckin si algún viajero ya hizo el check-in', async () => {
    const con = await detalle('PAGADA', true, [
      tiquete('t1', 'Ana', 64, true),
      tiquete('t2', 'Luis', 65, false),
    ]).promesa;
    expect(con.cancelacionCompra?.conCheckin).toBe(true);
    const sin = await detalle('PAGADA', true, [tiquete('t1', 'Ana', 64, false)])
      .promesa;
    expect(sin.cancelacionCompra?.conCheckin).toBe(false);
  });

  it('lee el check-in en la misma consulta de los tiquetes (sin N+1)', async () => {
    const { promesa, query } = detalle('PAGADA', true, [
      tiquete('t1', 'Ana', 64, true),
      tiquete('t2', 'Luis', 65, false),
    ]);
    await promesa;
    const consultas = query.mock.calls
      .map(([sql]) => String(sql))
      .filter((sql) => sql.includes("c.estado = 'CONFIRMADO'"));
    expect(consultas).toHaveLength(1);
  });
});
