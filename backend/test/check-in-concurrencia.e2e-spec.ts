import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CorreosCheckinService } from '../src/check-in/correos-check-in';
import {
  etiquetaSilla,
  numeroDeEtiqueta,
} from '../src/check-in/dominio/cabina';
import { IntentosCheckinService } from '../src/check-in/intentos-check-in.service';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { TipoVuelo } from '../src/common/enums/tipo-vuelo.enum';
import { CorreoService } from '../src/correo/correo.service';
import {
  Barrera,
  bloquearFila,
  esperarBloqueados,
} from './utilidades/barrera-bloqueo';
import {
  Escenario,
  agregarCompra,
  crearEscenario,
  infraccionesDeSillas,
  sillasOcupadas,
} from './utilidades/check-in-prueba';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

// Generar cada PDF dentro de Jest tarda unos segundos (zlib y PNG en el entorno aislado).
jest.setTimeout(180_000);

interface Respuesta {
  status: number;
  body: Record<string, unknown> & { codigo?: string; mensaje?: string };
}

interface Viajero {
  idTiquete: string;
  silla: string | null;
  estado: string;
}

/**
 * Concurrencia del check-in y de la silla (PRU-7, BD-6, SL4): cada caso retiene
 * con la barrera de la 016 una fila (el vuelo o la reserva) para que las
 * transacciones queden esperando de verdad antes de seguir. Las peticiones se
 * lanzan en un orden fijo y se espera a verlas en espera, así que el orden en que
 * ganan el bloqueo es el de lanzamiento (los dos órdenes se prueban). Al final
 * de cada caso: ninguna silla OCUPADA sin tiquete ni tiquete con silla DISPONIBLE.
 */
describe('Check-in: concurrencia (e2e, PRU-7, BD-6, SL4)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let correosCheckin: CorreosCheckinService;
  let intentos: IntentosCheckinService;
  let tokenAdmin: string;

  const enviar = (r: request.Test): Promise<Respuesta> =>
    // `.then` envía la petición sin esperar su respuesta.
    r.then((x) => ({ status: x.status, body: x.body as Respuesta['body'] }));
  const http = () => request(app.getHttpServer());

  const buscar = async (e: Escenario): Promise<string> => {
    const r = await http()
      .post('/api/check-in/rapido')
      .send({
        codigoReserva: e.codigoReserva,
        documento: e.viajeros[0].documento,
      })
      .expect(200);
    return (r.body as { token: string }).token;
  };
  const bloques = (e: Escenario, indices = e.idsTiquete.map((_, i) => i)) =>
    indices.map((i) => ({
      idTiquete: e.idsTiquete[i],
      documento: e.viajeros[i].documento,
      correo: `${e.viajeros[i].nombres.toLowerCase()}@correo.co`,
    }));
  const iniciar = (token: string, e: Escenario, indices?: number[]) =>
    enviar(
      http()
        .post('/api/check-in/iniciar')
        .set('X-Checkin-Token', token)
        .send({ bloques: bloques(e, indices) }),
    );
  const confirmar = (token: string) =>
    enviar(
      http()
        .post('/api/check-in/confirmar')
        .set('X-Checkin-Token', token)
        .send({}),
    );
  const cambiarSilla = (token: string, idTiquete: string, silla: string) =>
    enviar(
      http()
        .put(`/api/check-in/tiquetes/${idTiquete}/silla`)
        .set('X-Checkin-Token', token)
        .send({ silla }),
    );
  const cancelarCompra = (e: Escenario) =>
    enviar(
      http()
        .post(`/api/compras/${e.idReserva}/cancelacion`)
        .set('Authorization', `Bearer ${firmarToken(e.cuenta.id)}`),
    );
  const fuerzaMayor = (e: Escenario) =>
    enviar(
      http()
        .post(`/api/admin/vuelos/${e.codigoVuelo}/fuerza-mayor`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ version: 1, motivo: 'HUELGA' }),
    );

  /** Retiene una fila con `FOR UPDATE`; la barrera la suelta el propio caso. */
  const barreraVuelo = (codigo: number) =>
    bloquearFila(ds, `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`, [
      codigo,
    ]);
  const barreraReserva = (id: string) =>
    bloquearFila(ds, `SELECT 1 FROM reserva WHERE id_reserva = $1 FOR UPDATE`, [
      id,
    ]);

  /**
   * Lanza las peticiones una a una, esperando a ver cada una en espera, suelta la
   * barrera y devuelve las respuestas en el mismo orden.
   */
  const enOrden = async (
    barrera: Barrera,
    lanzar: (() => Promise<Respuesta>)[],
  ): Promise<Respuesta[]> => {
    try {
      const pendientes: Promise<Respuesta>[] = [];
      for (const [i, l] of lanzar.entries()) {
        pendientes.push(l());
        await esperarBloqueados(ds, i + 1);
      }
      await barrera.soltar();
      return await Promise.all(pendientes);
    } finally {
      await barrera.soltar();
    }
  };

  const filasCheckin = (): Promise<{ id_tiquete: string; estado: string }[]> =>
    ds.query(`SELECT id_tiquete, estado FROM checkin ORDER BY id_tiquete`);
  const estadoReserva = async (id: string): Promise<string> => {
    const f: { estado: string }[] = await ds.query(
      `SELECT estado FROM reserva WHERE id_reserva = $1`,
      [id],
    );
    return f[0].estado;
  };
  const tiquetesConSilla = async (e: Escenario): Promise<number> => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM tiquete
       WHERE id_reserva = $1 AND id_silla IS NOT NULL`,
      [e.idReserva],
    );
    return Number(f[0].n);
  };
  const sillasDistintasAsignadas = async (): Promise<number> => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(DISTINCT id_silla)::text AS n FROM tiquete WHERE id_silla IS NOT NULL`,
    );
    return Number(f[0].n);
  };
  const sinSillasHuerfanas = async (): Promise<void> => {
    expect(await infraccionesDeSillas(ds)).toBe(0);
  };
  const sinErrores500 = (r: Respuesta[]): void => {
    for (const x of r) {
      expect(x.status).toBeLessThan(500);
    }
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
    correosCheckin = app.get(CorreosCheckinService);
    intentos = app.get(IntentosCheckinService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    intentos.limpiar();
    // Si la compra se cancela entre el COMMIT y el PDF, el log del fallo (CK9) no ensucia la salida.
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('caso 2: iniciar el check-in y cancelar la compra a la vez', () => {
    it('gana iniciar: el check-in asigna las sillas y la cancelación las libera todas', async () => {
      const e = await crearEscenario(ds, { conPago: true });
      const token = await buscar(e);
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [inicio, cancelacion] = await enOrden(barrera, [
        () => iniciar(token, e),
        () => cancelarCompra(e),
      ]);
      expect(inicio.status).toBe(200);
      expect(cancelacion.status).toBe(200);
      expect(await estadoReserva(e.idReserva)).toBe('CANCELADA');
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await tiquetesConSilla(e)).toBe(0);
      await sinSillasHuerfanas();
    });

    it('gana cancelar: iniciar recibe 409 «compra cancelada» y no queda ninguna silla ocupada', async () => {
      const e = await crearEscenario(ds, { conPago: true });
      const token = await buscar(e);
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [cancelacion, inicio] = await enOrden(barrera, [
        () => cancelarCompra(e),
        () => iniciar(token, e),
      ]);
      expect(cancelacion.status).toBe(200);
      expect(inicio.status).toBe(409);
      expect(inicio.body.codigo).toBe('CHECKIN_NO_DISPONIBLE');
      expect(inicio.body.mensaje).toBe('Esta compra fue cancelada.');
      expect(await estadoReserva(e.idReserva)).toBe('CANCELADA');
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await tiquetesConSilla(e)).toBe(0);
      await sinSillasHuerfanas();
    });
  });

  describe('caso 3: confirmar el check-in y cancelar la compra a la vez', () => {
    const prepararConSillas = async () => {
      const e = await crearEscenario(ds, { conPago: true });
      const token = await buscar(e);
      const r = await iniciar(token, e);
      expect(r.status).toBe(200);
      return { e, token: r.body.token as string };
    };

    it('gana confirmar: el CHECKIN se crea y la cancelación lo anula y libera las sillas', async () => {
      const { e, token } = await prepararConSillas();
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [confirmacion, cancelacion] = await enOrden(barrera, [
        () => confirmar(token),
        () => cancelarCompra(e),
      ]);
      expect(confirmacion.status).toBe(200);
      expect(cancelacion.status).toBe(200);
      await correosCheckin.esperarPendientes();
      const filas = await filasCheckin();
      expect(filas).toHaveLength(3);
      expect(filas.every((f) => f.estado === 'ANULADO')).toBe(true);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await tiquetesConSilla(e)).toBe(0);
      await sinSillasHuerfanas();
    });

    it('gana cancelar: confirmar recibe 409, no hay CHECKIN y las sillas quedan libres', async () => {
      const { e, token } = await prepararConSillas();
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [cancelacion, confirmacion] = await enOrden(barrera, [
        () => cancelarCompra(e),
        () => confirmar(token),
      ]);
      expect(cancelacion.status).toBe(200);
      expect(confirmacion.status).toBe(409);
      expect(confirmacion.body.codigo).toBe('CHECKIN_NO_DISPONIBLE');
      expect(await filasCheckin()).toHaveLength(0);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await tiquetesConSilla(e)).toBe(0);
      await sinSillasHuerfanas();
    });

    it('nunca queda un CHECKIN CONFIRMADO en una compra cancelada', async () => {
      const { e, token } = await prepararConSillas();
      const barrera = await barreraVuelo(e.codigoVuelo);
      sinErrores500(
        await enOrden(barrera, [
          () => confirmar(token),
          () => cancelarCompra(e),
        ]),
      );
      await correosCheckin.esperarPendientes();
      const f: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM checkin c
         JOIN tiquete t ON t.id_tiquete = c.id_tiquete
         JOIN reserva r ON r.id_reserva = t.id_reserva
         WHERE c.estado = 'CONFIRMADO' AND r.estado = 'CANCELADA'`,
      );
      expect(Number(f[0].n)).toBe(0);
    });
  });

  describe('caso 4: iniciar el check-in y la fuerza mayor del vuelo a la vez', () => {
    it('gana iniciar: la fuerza mayor espera el FOR SHARE y después libera todas las sillas', async () => {
      const e = await crearEscenario(ds);
      const token = await buscar(e);
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [inicio, fuerza] = await enOrden(barrera, [
        () => iniciar(token, e),
        () => fuerzaMayor(e),
      ]);
      expect(inicio.status).toBe(200);
      expect(fuerza.status).toBe(200);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await tiquetesConSilla(e)).toBe(0);
      await sinSillasHuerfanas();
    });

    it('gana la fuerza mayor: iniciar recibe 409 «vuelo cancelado» y no queda ninguna silla ocupada', async () => {
      const e = await crearEscenario(ds);
      const token = await buscar(e);
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [fuerza, inicio] = await enOrden(barrera, [
        () => fuerzaMayor(e),
        () => iniciar(token, e),
      ]);
      expect(fuerza.status).toBe(200);
      expect(inicio.status).toBe(409);
      expect(inicio.body.codigo).toBe('CHECKIN_NO_DISPONIBLE');
      expect(inicio.body.mensaje).toBe('Este vuelo fue cancelado.');
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await tiquetesConSilla(e)).toBe(0);
      await sinSillasHuerfanas();
    });

    it('confirmar y la fuerza mayor a la vez: o el CHECKIN se crea y se anula, o la confirmación se rechaza', async () => {
      const e = await crearEscenario(ds);
      const token = await buscar(e);
      const inicio = await iniciar(token, e);
      const barrera = await barreraVuelo(e.codigoVuelo);
      const [confirmacion, fuerza] = await enOrden(barrera, [
        () => confirmar(inicio.body.token as string),
        () => fuerzaMayor(e),
      ]);
      expect(confirmacion.status).toBe(200);
      expect(fuerza.status).toBe(200);
      await correosCheckin.esperarPendientes();
      const filas = await filasCheckin();
      expect(filas).toHaveLength(3);
      expect(filas.every((f) => f.estado === 'ANULADO')).toBe(true);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      await sinSillasHuerfanas();
    });
  });

  describe('caso 5: dos «Iniciar» del mismo tiquete a la vez', () => {
    it('una sola silla OCUPADA para ese tiquete y las dos respuestas dicen la misma', async () => {
      const e = await crearEscenario(ds);
      const token = await buscar(e);
      // La barrera retiene la reserva: los dos entran al vuelo (FOR SHARE) y esperan la reserva.
      const barrera = await barreraReserva(e.idReserva);
      const r = await enOrden(barrera, [
        () => iniciar(token, e, [0]),
        () => iniciar(token, e, [0]),
      ]);
      expect(r.map((x) => x.status)).toEqual([200, 200]);
      const sillas = r.map(
        (x) =>
          (x.body.viajeros as Viajero[]).find(
            (v) => v.idTiquete === e.idsTiquete[0],
          )?.silla,
      );
      expect(sillas[0]).toBeTruthy();
      expect(sillas[1]).toBe(sillas[0]);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(1);
      expect(await tiquetesConSilla(e)).toBe(1);
      await sinSillasHuerfanas();
    });
  });

  describe('caso 6: «Iniciar» de compras distintas del mismo vuelo a la vez', () => {
    it('cinco compras reciben cinco sillas distintas, sin errores ni interbloqueo', async () => {
      const base = await crearEscenario(ds, {
        viajeros: [
          { nombres: 'Ana', apellidos: 'Uno', documento: '1088000200' },
        ],
      });
      const compras = [base];
      for (const [i, nombre] of ['Beto', 'Cira', 'Dani', 'Eva'].entries()) {
        compras.push(
          await agregarCompra(ds, base, {
            nombres: nombre,
            apellidos: 'Prueba',
            documento: `108800020${i + 1}`,
          }),
        );
      }
      const tokens = await Promise.all(compras.map((c) => buscar(c)));
      const barrera = await barreraVuelo(base.codigoVuelo);
      const r = await enOrden(
        barrera,
        compras.map((c, i) => () => iniciar(tokens[i], c)),
      );
      expect(r.map((x) => x.status)).toEqual([200, 200, 200, 200, 200]);
      expect(await sillasOcupadas(ds, base.codigoVuelo)).toBe(5);
      expect(await sillasDistintasAsignadas()).toBe(5);
      await sinSillasHuerfanas();
    });

    it('SKIP LOCKED: con todas las sillas económicas retenidas menos una, «Iniciar» recibe esa sin esperar a nadie', async () => {
      const e = await crearEscenario(ds);
      const token = await buscar(e);
      // Otra transacción tiene bloqueadas 124 de las 125 sillas económicas (la 77 queda libre).
      const sillas = await bloquearFila(
        ds,
        `SELECT 1 FROM silla
         WHERE codigo_vuelo = $1 AND clase = 'ECONOMICA' AND numero <> 77
         FOR UPDATE`,
        [e.codigoVuelo],
      );
      try {
        // Un solo viajero: si esperara la retención, esta petición no terminaría.
        const r = await iniciar(token, e, [0]);
        expect(r.status).toBe(200);
        const silla = (r.body.viajeros as Viajero[]).find(
          (v) => v.idTiquete === e.idsTiquete[0],
        )?.silla;
        expect(silla).toBe(etiquetaSilla(e.tipoVuelo, 77));
      } finally {
        await sillas.soltar();
      }
      await sinSillasHuerfanas();
    });
  });

  describe('caso 7: doble «Confirmar»', () => {
    it('un solo CHECKIN y un solo correo por viajero; el segundo recibe 409', async () => {
      const e = await crearEscenario(ds);
      const token = await buscar(e);
      const inicio = await iniciar(token, e);
      expect(inicio.status).toBe(200);
      const tokenConTiquetes = inicio.body.token as string;
      const barrera = await barreraReserva(e.idReserva);
      const r = await enOrden(barrera, [
        () => confirmar(tokenConTiquetes),
        () => confirmar(tokenConTiquetes),
      ]);
      expect(r.map((x) => x.status)).toEqual([200, 409]);
      expect(r[1].body.codigo).toBe('CHECKIN_NO_DISPONIBLE');

      await correosCheckin.esperarPendientes();
      await correo.esperarPendientes();
      const filas = await filasCheckin();
      expect(filas).toHaveLength(3);
      expect(filas.every((f) => f.estado === 'CONFIRMADO')).toBe(true);
      const pasabordos = correo
        .correosEnMemoria()
        .filter((c) => (c.adjuntos?.length ?? 0) > 0);
      expect(pasabordos).toHaveLength(3);
      expect(new Set(pasabordos.map((c) => c.para)).size).toBe(3);
      await sinSillasHuerfanas();
    });
  });

  describe('caso 1: dos pasajeros de compras distintas eligen la misma silla', () => {
    /** Dos compras de un viajero en el mismo vuelo, cada una con su silla ya asignada por «Iniciar». */
    const dosCompras = async () => {
      const a = await crearEscenario(ds, {
        viajeros: [
          { nombres: 'Ana', apellidos: 'Uno', documento: '1088000300' },
        ],
      });
      const b = await agregarCompra(ds, a, {
        nombres: 'Beto',
        apellidos: 'Dos',
        documento: '1088000301',
      });
      const iniciarCon = async (e: Escenario) => {
        const r = await iniciar(await buscar(e), e);
        expect(r.status).toBe(200);
        return r.body.token as string;
      };
      return { a, b, tokenA: await iniciarCon(a), tokenB: await iniciarCon(b) };
    };
    const filaTiquete = async (id: string) => {
      const f: { numero: number; cambio: boolean }[] = await ds.query(
        `SELECT s.numero, t.cambio_silla_usado AS cambio FROM tiquete t
         JOIN silla s ON s.id_silla = t.id_silla WHERE t.id_tiquete = $1`,
        [id],
      );
      return f[0];
    };
    /** La silla 18D, para retenerla hasta que las dos peticiones estén esperándola. */
    const barreraSilla = (codigo: number, etiqueta: string) =>
      bloquearFila(
        ds,
        `SELECT 1 FROM silla WHERE codigo_vuelo = $1 AND numero = $2 FOR UPDATE`,
        [codigo, numeroDeEtiqueta(TipoVuelo.NACIONAL, etiqueta)],
      );

    it.each([
      ['la primera en pedirla', 0],
      ['la segunda en pedirla', 1],
    ])(
      'gana %s: una recibe 200 y la otra 409 SILLA_NO_DISPONIBLE sin gastar su cambio',
      async (_nombre, ganadora) => {
        const { a, b, tokenA, tokenB } = await dosCompras();
        const compras = [
          { e: a, token: tokenA },
          { e: b, token: tokenB },
        ];
        const antes = await Promise.all(
          compras.map((c) => filaTiquete(c.e.idsTiquete[0])),
        );
        const barrera = await barreraSilla(a.codigoVuelo, '18D');
        const pedir = (c: (typeof compras)[number]) => () =>
          cambiarSilla(c.token, c.e.idsTiquete[0], '18D');
        const orden = ganadora === 0 ? compras : [...compras].reverse();
        const r = await enOrden(barrera, orden.map(pedir));

        expect(r.map((x) => x.status)).toEqual([200, 409]);
        expect(r[1].body.codigo).toBe('SILLA_NO_DISPONIBLE');
        sinErrores500(r);

        const [ganador, perdedor] = orden;
        const despuesGanador = await filaTiquete(ganador.e.idsTiquete[0]);
        const despuesPerdedor = await filaTiquete(perdedor.e.idsTiquete[0]);
        const numero18D = numeroDeEtiqueta(TipoVuelo.NACIONAL, '18D');
        expect(despuesGanador).toEqual({ numero: numero18D, cambio: true });
        // El perdedor conserva su silla y su único cambio.
        const suAntes = antes[compras.indexOf(perdedor)];
        expect(despuesPerdedor).toEqual({
          numero: suAntes.numero,
          cambio: false,
        });
        // Dos sillas ocupadas: la 18D del ganador y la original del perdedor.
        expect(await sillasOcupadas(ds, a.codigoVuelo)).toBe(2);
        expect(await sillasDistintasAsignadas()).toBe(2);
        await sinSillasHuerfanas();
      },
    );

    it('dos cambios cruzados (cada uno pide la silla del otro) no se interbloquean: los dos reciben 409 y conservan su silla', async () => {
      const { a, b, tokenA, tokenB } = await dosCompras();
      const silla = async (e: Escenario) =>
        etiquetaSilla(
          TipoVuelo.NACIONAL,
          (await filaTiquete(e.idsTiquete[0])).numero,
        );
      const [sa, sb] = [await silla(a), await silla(b)];
      // La barrera es el vuelo: las dos peticiones lo comparten y luego pelean sus sillas.
      const barrera = await barreraVuelo(a.codigoVuelo);
      const r = await enOrden(barrera, [
        () => cambiarSilla(tokenA, a.idsTiquete[0], sb),
        () => cambiarSilla(tokenB, b.idsTiquete[0], sa),
      ]);
      sinErrores500(r);
      expect(r.map((x) => x.status)).toEqual([409, 409]);
      expect(await silla(a)).toBe(sa);
      expect(await silla(b)).toBe(sb);
      expect(await sillasOcupadas(ds, a.codigoVuelo)).toBe(2);
      await sinSillasHuerfanas();
    });
  });
});
