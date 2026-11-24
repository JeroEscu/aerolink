import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearNoticia,
  crearReserva,
  crearTarjeta,
  crearViajero,
  crearVuelo,
  resolverTiquetes,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA_MS = 3_600_000;
const enDias = (d: number) => new Date(Date.now() + d * 24 * HORA_MS);
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

const MOTIVO = 'Huelga o paro del personal';

interface Pagina {
  idReserva: string;
  codigoReserva: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    tipo: string;
    salida: { ciudad: string; zona: string };
  };
  motivo: string | null;
  plazo: string;
  tarjeta: { tipo: string; ultimos4: string };
  incluyeMenor: boolean;
  viajeros: {
    idTiquete: string;
    nombres: string;
    apellidos: string;
    menor: boolean;
    edad: number;
    clase: string;
    precioPagado: string;
    vuelosNoDisponibles: number[];
  }[];
  candidatos: {
    codigo: number;
    origen: string;
    destino: string;
    tipo: string;
    accion: string;
    cupos: { ECONOMICA: number; PRIMERA: number };
  }[];
  ocupacion: { codigoVuelo: number; tiquetesPagados: number }[];
}

interface Resultado {
  idReserva: string;
  codigoReserva: string;
  reprogramados: number;
  reubicados: number;
  reembolsados: number;
  totalReembolsado: string;
  reservasNuevas: { id: string; codigoReserva: string; codigoVuelo: number }[];
}

type Solucion = {
  idTiquete: string;
  tipo: 'REPROGRAMAR' | 'REUBICAR' | 'REINTEGRAR';
  codigoVueloNuevo?: number;
};

describe('Solución de la fuerza mayor por el comprador (e2e, HU-12, E6, E10)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;

  const http = () => request(app.getHttpServer());
  const obtener = (idReserva: string, token: string) =>
    http()
      .get(`/api/reservas/${idReserva}/solucion`)
      .set('Authorization', `Bearer ${token}`);
  const confirmar = (
    idReserva: string,
    cuerpo: Record<string, unknown>,
    token: string,
  ) =>
    http()
      .post(`/api/reservas/${idReserva}/solucion`)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  const codigoError = (r: { body: unknown }) => (r.body as CuerpoError).codigo;
  const errores = (r: { body: unknown }) =>
    (r.body as CuerpoError).errores ?? [];
  const cliente = async (correoCuenta?: string) =>
    (await crearCuenta(ds, { correo: correoCuenta })).id;
  const para = (destinatario: string) =>
    correo.correosEnMemoria().filter((c) => c.para === destinatario);

  /** Estado de lo que una solución escribe, para comprobar que un error no cambia nada. */
  const foto = async (): Promise<string> =>
    JSON.stringify(
      await ds.query(
        `SELECT
           (SELECT count(*) FROM reserva) AS reservas,
           (SELECT count(*) FROM tiquete) AS tiquetes,
           (SELECT count(*) FROM resolucion_afectacion) AS resoluciones,
           (SELECT count(*) FROM movimiento_financiero) AS movimientos,
           (SELECT coalesce(sum(saldo), 0) FROM tarjeta_simulada) AS saldos,
           (SELECT string_agg(codigo_vuelo || estado || version, ',' ORDER BY codigo_vuelo) FROM vuelo) AS vuelos,
           (SELECT string_agg(estado, ',' ORDER BY codigo_reserva) FROM reserva) AS estados`,
      ),
    );
  const saldo = async (idTarjeta: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return f[0].saldo;
  };
  const ultimos4 = async (idTarjeta: string): Promise<string> => {
    const f: { u: string }[] = await ds.query(
      `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return f[0].u;
  };
  const llenar = async (codigo: number, clase: Clase, cantidad: number) => {
    const r = await crearReserva(ds, {
      codigoVuelo: codigo,
      idCliente: await cliente(),
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase }],
    });
    if (cantidad > 1) {
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         SELECT $1::uuid, t.id_viajero, $2::varchar, 100000, 0
         FROM tiquete t, generate_series(1, $4::int) WHERE t.id_tiquete = $3::uuid`,
        [r.id, clase, r.idsTiquete[0], cantidad - 1],
      );
    }
  };
  /** Crea un vuelo CANCELADO con la noticia de la cancelación (el motivo vive ahí, P5). */
  const vueloCancelado = async (
    salida: Date,
    origen = 'Bogotá',
    destino = 'Medellín',
  ) => {
    const v = await crearVuelo(ds, {
      origen,
      destino,
      salida,
      estado: EstadoVuelo.CANCELADO,
    });
    await crearNoticia(ds, {
      codigoVuelo: v.codigo,
      tipo: 'CANCELACION',
      titulo: `Vuelo ${v.codigo} cancelado por fuerza mayor`,
      contenido: `${origen} → ${destino}\nSale el 01/01/2027 a las 10:00 · ${origen}, UTC-5\nMotivo: ${MOTIVO}`,
    });
    return v;
  };

  /**
   * Vuelo V (Bogotá → Medellín) CANCELADO con plazo vigente; dos candidatos
   * (N1 misma ruta, N2 Bogotá → Cartagena); la reserva RA del comprador A con
   * tres tiquetes y la RB del comprador B con uno.
   */
  const montar = async () => {
    const v = await vueloCancelado(enDias(5));
    const n1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    const n2 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Cartagena',
      salida: enDias(7),
    });
    const a = await cliente('a@correo.co');
    const b = await cliente('b@correo.co');
    const tarjetaA = await crearTarjeta(ds, a, 1_000_000, { tipo: 'DEBITO' });
    const tarjetaB = await crearTarjeta(ds, b, 1_000_000);
    const ra = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: a,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjetaA,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 157250 },
        { clase: Clase.ECONOMICA, precioPagado: 100000 },
        { clase: Clase.PRIMERA, precioPagado: 300000 },
      ],
    });
    const rb = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: b,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjetaB,
      tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 157250 }],
    });
    return {
      v,
      n1,
      n2,
      a,
      b,
      tokenA: firmarToken(a),
      tokenB: firmarToken(b),
      tarjetaA,
      tarjetaB,
      ra,
      rb,
    };
  };
  type Montaje = Awaited<ReturnType<typeof montar>>;

  /** Dos reprogramados a N1 y uno reubicado a N2 (sin reembolso). */
  const completa = (m: Montaje): Solucion[] => [
    {
      idTiquete: m.ra.idsTiquete[0],
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: m.n1.codigo,
    },
    {
      idTiquete: m.ra.idsTiquete[1],
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: m.n1.codigo,
    },
    {
      idTiquete: m.ra.idsTiquete[2],
      tipo: 'REUBICAR',
      codigoVueloNuevo: m.n2.codigo,
    },
  ];
  const reembolsarTodo = (idsTiquete: string[]): Solucion[] =>
    idsTiquete.map((idTiquete) => ({ idTiquete, tipo: 'REINTEGRAR' }));

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
  });

  describe('GET: la página de la solución (F3.1, F3.2)', () => {
    it('F3.1: trae el vuelo cancelado, el motivo, el plazo, la tarjeta, los viajeros con su clase y precio, y los candidatos', async () => {
      const m = await montar();
      const r = await obtener(m.ra.id, m.tokenA).expect(200);
      const p = r.body as Pagina;
      expect(p).toMatchObject({
        idReserva: m.ra.id,
        codigoReserva: m.ra.codigo,
        vuelo: {
          codigo: m.v.codigo,
          origen: 'Bogotá',
          destino: 'Medellín',
          tipo: 'NACIONAL',
          salida: { ciudad: 'Bogotá', zona: 'UTC-5' },
        },
        motivo: MOTIVO,
        plazo: new Date(m.v.salida.getTime() - HORA_MS).toISOString(),
        tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4(m.tarjetaA) },
        incluyeMenor: false,
      });
      expect(p.viajeros).toHaveLength(3);
      expect(p.viajeros.map((v) => v.precioPagado).sort()).toEqual([
        '100000',
        '157250',
        '300000',
      ]);
      expect(p.viajeros.map((v) => v.idTiquete).sort()).toEqual(
        [...m.ra.idsTiquete].sort(),
      );
      expect(p.candidatos.map((c) => [c.codigo, c.accion])).toEqual([
        [m.n1.codigo, 'REPROGRAMAR'],
        [m.n2.codigo, 'REUBICAR'],
      ]);
      // Sin datos de otras personas, documentos ni claves.
      const texto = JSON.stringify(p);
      expect(texto).not.toMatch(/correo|dni|documento|claveDocumento/i);
      expect(texto).not.toContain(m.b);
    });

    it('F3.1: el plazo de un vuelo internacional es 3 h antes de la salida', async () => {
      const v = await vueloCancelado(enDias(5), 'Bogotá', 'Miami');
      const a = await cliente();
      const tarjeta = await crearTarjeta(ds, a, 1_000_000);
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const res = await obtener(r.id, firmarToken(a)).expect(200);
      expect((res.body as Pagina).plazo).toBe(
        new Date(v.salida.getTime() - 3 * HORA_MS).toISOString(),
      );
      expect((res.body as Pagina).vuelo.tipo).toBe('INTERNACIONAL');
    });

    it('F3.1 (K7): otro cliente 404; administrador y root 403; visitante 401; id no válido o EN_CARRITO o RESERVADA 404', async () => {
      const m = await montar();
      await obtener(m.ra.id, m.tokenB).expect(404);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      await obtener(m.ra.id, firmarToken(admin.id)).expect(403);
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      await obtener(m.ra.id, firmarToken(root.id)).expect(403);
      await http().get(`/api/reservas/${m.ra.id}/solucion`).expect(401);
      await obtener('no-es-uuid', m.tokenA).expect(404);
      await obtener('11111111-1111-4111-8111-111111111111', m.tokenA).expect(
        404,
      );
      const sinPagar = await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await obtener(sinPagar.id, m.tokenA).expect(404);
      const enCarrito = await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.EN_CARRITO,
        tiquetes: [],
      });
      await obtener(enCarrito.id, m.tokenA).expect(404);
    });

    it('B1.1: la reserva con un menor lo marca (adulto en primera y menor de 9 años en económica)', async () => {
      const v = await vueloCancelado(enDias(5));
      const c = await cliente();
      const tarjeta = await crearTarjeta(ds, c, 1_000_000);
      const adulto = await crearViajero(ds);
      const menor = await crearViajero(ds, {
        fechaNacimiento: `${new Date().getUTCFullYear() - 9}-01-01`,
      });
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [adulto, menor],
        tiquetes: [{ clase: Clase.PRIMERA }, { clase: Clase.ECONOMICA }],
      });
      const res = await obtener(r.id, firmarToken(c)).expect(200);
      const p = res.body as Pagina;
      expect(p.incluyeMenor).toBe(true);
      expect(p.viajeros.filter((x) => x.menor)).toHaveLength(1);
      expect(p.viajeros.find((x) => x.menor)).toMatchObject({
        menor: true,
        edad: 9,
        clase: 'ECONOMICA',
      });
      expect(p.viajeros.find((x) => !x.menor)?.clase).toBe('PRIMERA');
    });

    it('B1.1: la tarjeta de un T′ sale de la cadena id_reserva_origen, de uno y de dos saltos', async () => {
      const v = await vueloCancelado(enDias(5));
      const antes = await crearVuelo(ds, { salida: enDias(4) });
      const c = await cliente();
      const tarjeta = await crearTarjeta(ds, c, 500_000);
      const r0 = await crearReserva(ds, {
        codigoVuelo: antes.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      });
      const r1 = await crearReserva(ds, {
        codigoVuelo: antes.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idReservaOrigen: r0.id,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const unSalto = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idReservaOrigen: r0.id,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const dosSaltos = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idReservaOrigen: r1.id,
        tiquetes: [{ clase: Clase.PRIMERA }],
      });
      const u = await ultimos4(tarjeta);
      for (const r of [unSalto, dosSaltos]) {
        const res = await obtener(r.id, firmarToken(c)).expect(200);
        expect((res.body as Pagina).tarjeta.ultimos4).toBe(u);
      }
    });

    it('B1.2 y F3.2: candidatos con la acción según la ruta; excluye el cancelado, otros estados, salida pasada y el cierre de U2; cupos por clase', async () => {
      const m = await montar();
      const igual = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(8),
      });
      const mismoDestino = await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Medellín',
        salida: enDias(9),
      });
      const internacional = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Miami',
        salida: enDias(10),
      });
      const sinCupo = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(11),
      });
      await llenar(sinCupo.codigo, Clase.ECONOMICA, 125);
      await llenar(igual.codigo, Clase.PRIMERA, 3);
      // Excluidos:
      await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enDias(6),
      }); // ruta inversa
      await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Cartagena',
        salida: enDias(6),
      }); // nada en común
      for (const estado of [EstadoVuelo.CANCELADO, EstadoVuelo.REALIZADO]) {
        await crearVuelo(ds, {
          origen: 'Bogotá',
          destino: 'Medellín',
          salida: enDias(6),
          estado,
        });
      }
      await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enHoras(-2),
      }); // PROGRAMADO con salida pasada
      await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enHoras(0.5),
      }); // dentro del cierre de U2 (1 h nacional)

      const r = await obtener(m.ra.id, m.tokenA).expect(200);
      const candidatos = (r.body as Pagina).candidatos;
      expect(candidatos.map((x) => [x.codigo, x.accion])).toEqual([
        [m.n1.codigo, 'REPROGRAMAR'],
        [m.n2.codigo, 'REUBICAR'],
        [igual.codigo, 'REPROGRAMAR'],
        [mismoDestino.codigo, 'REUBICAR'],
        [internacional.codigo, 'REUBICAR'],
        [sinCupo.codigo, 'REPROGRAMAR'],
      ]);
      expect(candidatos[0].cupos).toEqual({ ECONOMICA: 125, PRIMERA: 25 });
      expect(candidatos[2].cupos).toEqual({ ECONOMICA: 125, PRIMERA: 22 });
      expect(candidatos[4]).toMatchObject({
        tipo: 'INTERNACIONAL',
        cupos: { ECONOMICA: 200, PRIMERA: 50 },
      });
      // Sin cupo en la clase: aparece, para mostrarlo deshabilitado.
      expect(candidatos[5].cupos).toEqual({ ECONOMICA: 0, PRIMERA: 25 });
    });

    it('B1.3 y F3.2: la ocupación trae los tiquetes pagados del comprador por candidato; no ofrece al viajero el vuelo donde su documento ya tiene tiquete (J4) ni donde el comprador llegó a 5 (RF-20)', async () => {
      const v = await vueloCancelado(enDias(5));
      const otro = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(6),
      });
      const lleno = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(7),
      });
      const c = await cliente();
      const ajeno = await cliente();
      const tarjeta = await crearTarjeta(ds, c, 5_000_000);
      const v1 = await crearViajero(ds);
      const v2 = await crearViajero(ds);
      const ra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [v1, v2],
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      });
      // El comprador ya tiene 2 tiquetes pagados en `otro`; una reservada
      // vigente y una vencida no cuentan.
      await crearReserva(ds, {
        codigoVuelo: otro.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.PRIMERA }],
      });
      await crearReserva(ds, {
        codigoVuelo: otro.codigo,
        idCliente: c,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(5),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await crearReserva(ds, {
        codigoVuelo: otro.codigo,
        idCliente: c,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(-5),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      // 5 tiquetes en `lleno`: ningún viajero puede pasar allí.
      await crearReserva(ds, {
        codigoVuelo: lleno.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        tiquetes: Array.from({ length: 5 }, () => ({ clase: Clase.ECONOMICA })),
      });
      // El documento del primer viajero ya tiene un tiquete de otro cliente en `otro`.
      const doc: { tipo_documento: string; documento: string }[] =
        await ds.query(
          `SELECT tipo_documento, documento FROM viajero WHERE id_viajero = $1`,
          [v1],
        );
      const repetido = await crearViajero(ds, {
        tipoDocumento: doc[0].tipo_documento,
        documento: doc[0].documento,
        idCliente: ajeno,
      });
      await crearReserva(ds, {
        codigoVuelo: otro.codigo,
        idCliente: ajeno,
        estado: EstadoReserva.PAGADA,
        idsViajero: [repetido],
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });

      const r = await obtener(ra.id, firmarToken(c)).expect(200);
      const p = r.body as Pagina;
      expect(
        [...p.ocupacion].sort((x, y) => x.codigoVuelo - y.codigoVuelo),
      ).toEqual([
        { codigoVuelo: otro.codigo, tiquetesPagados: 2 },
        { codigoVuelo: lleno.codigo, tiquetesPagados: 5 },
      ]);
      const delPrimero = p.viajeros.find(
        (x) => x.idTiquete === ra.idsTiquete[0],
      );
      const delSegundo = p.viajeros.find(
        (x) => x.idTiquete === ra.idsTiquete[1],
      );
      expect([...(delPrimero?.vuelosNoDisponibles ?? [])].sort()).toEqual(
        [otro.codigo, lleno.codigo].sort(),
      );
      expect(delSegundo?.vuelosNoDisponibles).toEqual([lleno.codigo]);
      expect(JSON.stringify(p)).not.toMatch(/documentosActivos|claveDocumento/);
    });
  });

  describe('GET y POST: lo que no se puede elegir (F3.7)', () => {
    it('F3.7: un vuelo que no está cancelado: 409 SOLUCION_NO_DISPONIBLE «Esta compra no necesita una solución.»', async () => {
      const m = await montar();
      const r = await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: m.tarjetaA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const g = await obtener(r.id, m.tokenA).expect(409);
      expect(codigoError(g)).toBe('SOLUCION_NO_DISPONIBLE');
      expect((g.body as CuerpoError).mensaje).toBe(
        'Esta compra no necesita una solución.',
      );
      const antes = await foto();
      const p = await confirmar(
        r.id,
        { soluciones: reembolsarTodo(r.idsTiquete) },
        m.tokenA,
      ).expect(409);
      expect(codigoError(p)).toBe('SOLUCION_NO_DISPONIBLE');
      expect(await foto()).toBe(antes);
    });

    it('F3.7: una reserva que ya tiene solución: 409 «Esta compra ya tiene solución.» en el GET y en el POST, sin repetir el reembolso', async () => {
      const m = await montar();
      await confirmar(m.ra.id, { soluciones: completa(m) }, m.tokenA).expect(
        200,
      );
      const g = await obtener(m.ra.id, m.tokenA).expect(409);
      expect(codigoError(g)).toBe('SOLUCION_NO_DISPONIBLE');
      expect((g.body as CuerpoError).mensaje).toBe(
        'Esta compra ya tiene solución.',
      );
      const antes = await foto();
      const p = await confirmar(
        m.ra.id,
        { soluciones: reembolsarTodo(m.ra.idsTiquete) },
        m.tokenA,
      ).expect(409);
      expect(codigoError(p)).toBe('SOLUCION_NO_DISPONIBLE');
      expect((p.body as CuerpoError).mensaje).toBe(
        'Esta compra ya tiene solución.',
      );
      expect(await foto()).toBe(antes);
    });

    it('B2.8 y F3.7: si un solo tiquete ya tiene resolución, la reserva entera ya tiene solución (todo o nada)', async () => {
      const m = await montar();
      await ds.query(
        `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado)
         VALUES ($1, 'REINTEGRAR', 100000)`,
        [m.ra.idsTiquete[1]],
      );
      const antes = await foto();
      const r = await confirmar(
        m.ra.id,
        { soluciones: completa(m) },
        m.tokenA,
      ).expect(409);
      expect(codigoError(r)).toBe('SOLUCION_NO_DISPONIBLE');
      expect(await foto()).toBe(antes);
    });

    it('F3.7: con el plazo vencido, aunque la tarea no haya corrido, el GET y el POST dan 409 PLAZO_VENCIDO con el texto exacto, el tipo y los últimos 4 reales', async () => {
      const v = await vueloCancelado(enHoras(0.5));
      const a = await cliente();
      const tarjeta = await crearTarjeta(ds, a, 1_000_000, { tipo: 'DEBITO' });
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      });
      const texto = `Se venció el plazo para elegir. Reembolsaremos todo a Débito •••• ${await ultimos4(tarjeta)} en los próximos minutos.`;
      const token = firmarToken(a);
      const antes = await foto();
      const g = await obtener(r.id, token).expect(409);
      expect(codigoError(g)).toBe('PLAZO_VENCIDO');
      expect((g.body as CuerpoError).mensaje).toBe(texto);
      const p = await confirmar(
        r.id,
        { soluciones: reembolsarTodo(r.idsTiquete) },
        token,
      ).expect(409);
      expect(codigoError(p)).toBe('PLAZO_VENCIDO');
      expect((p.body as CuerpoError).mensaje).toBe(texto);
      expect(await foto()).toBe(antes);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('F3.7: la tarjeta de crédito se nombra «Crédito» en el mismo mensaje', async () => {
      const v = await vueloCancelado(enHoras(0.5));
      const a = await cliente();
      const tarjeta = await crearTarjeta(ds, a, 1_000_000, {
        tipo: 'CREDITO',
      });
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const g = await obtener(r.id, firmarToken(a)).expect(409);
      expect((g.body as CuerpoError).mensaje).toContain(
        `Crédito •••• ${await ultimos4(tarjeta)}`,
      );
    });
  });

  describe('POST: confirmar la solución (F3.3 a F3.6)', () => {
    it('F3.3: dos reprogramados y un reubicado; la reserva queda «Cancelada por la aerolínea» con las tres resoluciones del comprador (automatica = false)', async () => {
      const m = await montar();
      const r = await confirmar(
        m.ra.id,
        { soluciones: completa(m) },
        m.tokenA,
      ).expect(200);
      const cuerpo = r.body as Resultado;
      expect(cuerpo).toMatchObject({
        idReserva: m.ra.id,
        codigoReserva: m.ra.codigo,
        reprogramados: 2,
        reubicados: 1,
        reembolsados: 0,
        totalReembolsado: '0',
      });
      expect(
        cuerpo.reservasNuevas.map((x) => [x.codigoVuelo, x.codigoReserva]),
      ).toEqual([
        [m.n1.codigo, expect.stringMatching(/^R\d{6,}$/) as unknown],
        [m.n2.codigo, expect.stringMatching(/^R\d{6,}$/) as unknown],
      ]);
      const resoluciones: { tipo: string; automatica: boolean }[] =
        await ds.query(
          `SELECT tipo, automatica FROM resolucion_afectacion ORDER BY tipo`,
        );
      expect(resoluciones).toEqual([
        { tipo: 'REPROGRAMAR', automatica: false },
        { tipo: 'REPROGRAMAR', automatica: false },
        { tipo: 'REUBICAR', automatica: false },
      ]);
      const detalle = await http()
        .get(`/api/reservas/${m.ra.id}`)
        .set('Authorization', `Bearer ${m.tokenA}`)
        .expect(200);
      expect((detalle.body as { etiqueta: string }).etiqueta).toBe(
        'CANCELADA_AEROLINEA',
      );
      // La reserva del otro comprador sigue pendiente.
      const otra: unknown[] = await ds.query(
        `SELECT 1 FROM resolucion_afectacion WHERE id_tiquete = $1`,
        [m.rb.idsTiquete[0]],
      );
      expect(otra).toEqual([]);
    });

    it('B2.2: crea una reserva PAGADA por vuelo nuevo, sin PAGO, con los mismos tiquetes y sin silla; la de origen no cambia', async () => {
      const m = await montar();
      const antes: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM movimiento_financiero WHERE tipo = 'PAGO'`,
      );
      await confirmar(m.ra.id, { soluciones: completa(m) }, m.tokenA).expect(
        200,
      );

      const nuevas: {
        id_reserva: string;
        codigo_reserva: string;
        codigo_vuelo: number;
        id_cliente: string;
        estado: string;
        id_reserva_origen: string;
        fecha_vencimiento: Date | null;
      }[] = await ds.query(
        `SELECT * FROM reserva WHERE id_reserva_origen IS NOT NULL ORDER BY codigo_vuelo`,
      );
      expect(nuevas.map((x) => x.codigo_vuelo)).toEqual([
        m.n1.codigo,
        m.n2.codigo,
      ]);
      for (const n of nuevas) {
        expect(n).toMatchObject({
          id_reserva_origen: m.ra.id,
          id_cliente: m.a,
          estado: 'PAGADA',
          fecha_vencimiento: null,
        });
        expect(n.codigo_reserva).toMatch(/^R\d{6,}$/);
        expect([m.ra.codigo, m.rb.codigo]).not.toContain(n.codigo_reserva);
      }
      expect(nuevas[0].codigo_reserva).not.toBe(nuevas[1].codigo_reserva);

      const tiquetesNuevos: {
        clase: string;
        precio_pagado: string;
        id_silla: string | null;
        id_viajero: string;
      }[] = await ds.query(
        `SELECT clase, trunc(precio_pagado)::text AS precio_pagado, id_silla, id_viajero
         FROM tiquete WHERE id_reserva = ANY($1::uuid[]) ORDER BY precio_pagado`,
        [nuevas.map((n) => n.id_reserva)],
      );
      expect(tiquetesNuevos.map((t) => [t.clase, t.precio_pagado])).toEqual([
        ['ECONOMICA', '100000'],
        ['ECONOMICA', '157250'],
        ['PRIMERA', '300000'],
      ]);
      expect(tiquetesNuevos.every((t) => t.id_silla === null)).toBe(true);
      const originales: { id_viajero: string }[] = await ds.query(
        `SELECT id_viajero FROM tiquete WHERE id_reserva = $1`,
        [m.ra.id],
      );
      expect(tiquetesNuevos.map((t) => t.id_viajero).sort()).toEqual(
        originales.map((t) => t.id_viajero).sort(),
      );
      // La de origen conserva sus tiquetes y sus resoluciones.
      const deOrigen: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM tiquete t
         JOIN resolucion_afectacion ra ON ra.id_tiquete = t.id_tiquete
         WHERE t.id_reserva = $1`,
        [m.ra.id],
      );
      expect(Number(deOrigen[0].n)).toBe(3);
      const estadoOrigen: { estado: string }[] = await ds.query(
        `SELECT estado FROM reserva WHERE id_reserva = $1`,
        [m.ra.id],
      );
      expect(estadoOrigen[0].estado).toBe('PAGADA');
      // Sin PAGO nuevo.
      const despues: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM movimiento_financiero WHERE tipo = 'PAGO'`,
      );
      expect(despues[0].n).toBe(antes[0].n);
      // Los cupos de los vuelos nuevos bajan en esa clase.
      const cupos: { e: number }[] = await ds.query(
        `SELECT (125 - count(*) FILTER (WHERE t.clase = 'ECONOMICA'))::int AS e
         FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
         WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA'`,
        [m.n1.codigo],
      );
      expect(cupos[0].e).toBe(123);
    });

    it('E4.2: la reserva nueva copia fecha_pago y cada tiquete nuevo, precio, viajero y porcentaje', async () => {
      const m = await montar();
      await ds.query(
        `UPDATE reserva SET fecha_pago = '2026-01-05T10:00:00Z' WHERE id_reserva = $1`,
        [m.ra.id],
      );
      await ds.query(
        `UPDATE tiquete SET porcentaje_descuento = 15 WHERE id_reserva = $1`,
        [m.ra.id],
      );
      await confirmar(m.ra.id, { soluciones: completa(m) }, m.tokenA).expect(
        200,
      );
      const nuevos: {
        fecha_pago: Date;
        porcentaje_descuento: number;
        precio: string;
        mismo_viajero: boolean;
      }[] = await ds.query(
        `SELECT r.fecha_pago, t.porcentaje_descuento, trunc(t.precio_pagado)::text AS precio,
                EXISTS (SELECT 1 FROM tiquete o WHERE o.id_reserva = $1
                        AND o.id_viajero = t.id_viajero
                        AND o.precio_pagado = t.precio_pagado) AS mismo_viajero
         FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
         WHERE r.id_reserva_origen = $1`,
        [m.ra.id],
      );
      expect(nuevos).toHaveLength(3);
      for (const n of nuevos) {
        expect(new Date(n.fecha_pago).toISOString()).toBe(
          '2026-01-05T10:00:00.000Z',
        );
        expect(n.porcentaje_descuento).toBe(15);
        expect(n.mismo_viajero).toBe(true);
      }
      expect(nuevos.map((n) => n.precio).sort()).toEqual([
        '100000',
        '157250',
        '300000',
      ]);
    });

    it('B2.3 y F3.3: el reembolso guarda el monto, crea un REINTEGRO en la tarjeta del PAGO y sube el saldo exactamente', async () => {
      const m = await montar();
      // El PAGO sembrado ya descontó el saldo (W2, W6).
      expect(await saldo(m.tarjetaB)).toBe('842750');
      const r = await confirmar(
        m.rb.id,
        { soluciones: reembolsarTodo(m.rb.idsTiquete) },
        m.tokenB,
      ).expect(200);
      expect(r.body as Resultado).toMatchObject({
        reprogramados: 0,
        reubicados: 0,
        reembolsados: 1,
        totalReembolsado: '157250',
        reservasNuevas: [],
      });
      const res: { monto_reintegrado: string; automatica: boolean }[] =
        await ds.query(
          `SELECT trunc(monto_reintegrado)::text AS monto_reintegrado, automatica
           FROM resolucion_afectacion WHERE id_tiquete = $1`,
          [m.rb.idsTiquete[0]],
        );
      expect(res[0]).toEqual({
        monto_reintegrado: '157250',
        automatica: false,
      });
      const mov: {
        id_tarjeta: string;
        id_reserva: string;
        monto: string;
        tipo: string;
      }[] = await ds.query(
        `SELECT id_tarjeta, id_reserva, trunc(monto)::text AS monto, tipo
         FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
      );
      expect(mov).toEqual([
        {
          id_tarjeta: m.tarjetaB,
          id_reserva: m.rb.id,
          monto: '157250',
          tipo: 'REINTEGRO',
        },
      ]);
      expect(await saldo(m.tarjetaB)).toBe('1000000');
      expect(await saldo(m.tarjetaA)).toBe('442750'); // la de A no se tocó
    });

    it('E4.3: los REINTEGRO de una tarjeta encadenan saldo_posterior en orden y el saldo es la suma de sus movimientos', async () => {
      const m = await montar();
      const antes = BigInt(await saldo(m.tarjetaA));
      await confirmar(
        m.ra.id,
        { soluciones: reembolsarTodo(m.ra.idsTiquete) },
        m.tokenA,
      ).expect(200);
      const movs: { tipo: string; monto: string; saldo_posterior: string }[] =
        await ds.query(
          `SELECT tipo, trunc(monto)::text AS monto,
                  trunc(saldo_posterior)::text AS saldo_posterior
           FROM movimiento_financiero
           WHERE id_tarjeta = $1 AND tipo = 'REINTEGRO' ORDER BY numero`,
          [m.tarjetaA],
        );
      expect(movs.map((x) => x.monto).sort()).toEqual([
        '100000',
        '157250',
        '300000',
      ]);
      let corriente = antes;
      for (const x of movs) {
        corriente += BigInt(x.monto);
        expect(x.saldo_posterior).toBe(corriente.toString());
      }
      expect(await saldo(m.tarjetaA)).toBe(String(antes + 557250n));
      for (const t of [m.tarjetaA, m.tarjetaB]) {
        const suma: { s: string }[] = await ds.query(
          `SELECT trunc(sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END))::text AS s
           FROM movimiento_financiero WHERE id_tarjeta = $1`,
          [t],
        );
        expect(suma[0].s).toBe(await saldo(t));
      }
    });

    it('E4.4: una tarjeta vencida recibe el reembolso igual (W4)', async () => {
      const m = await montar();
      await ds.query(
        `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31' WHERE id_tarjeta = $1`,
        [m.tarjetaB],
      );
      await confirmar(
        m.rb.id,
        { soluciones: reembolsarTodo(m.rb.idsTiquete) },
        m.tokenB,
      ).expect(200);
      expect(await saldo(m.tarjetaB)).toBe('1000000');
      const movs: { tipo: string; saldo_posterior: string }[] = await ds.query(
        `SELECT tipo, trunc(saldo_posterior)::text AS saldo_posterior
         FROM movimiento_financiero WHERE id_tarjeta = $1 ORDER BY numero`,
        [m.tarjetaB],
      );
      expect(movs[movs.length - 1]).toEqual({
        tipo: 'REINTEGRO',
        saldo_posterior: '1000000',
      });
    });

    it('B2.4: el T′ de una reserva derivada se reembolsa a la tarjeta del PAGO de la cadena, con el REINTEGRO en la reserva derivada', async () => {
      const m = await montar();
      await confirmar(m.ra.id, { soluciones: completa(m) }, m.tokenA).expect(
        200,
      );
      // Ahora se cancela N1, donde A tiene una reserva derivada con dos T′.
      await ds.query(
        `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
        [m.n1.codigo],
      );
      await crearNoticia(ds, {
        codigoVuelo: m.n1.codigo,
        tipo: 'CANCELACION',
        contenido: `Bogotá → Medellín\nSale el 01/01/2027 a las 10:00 · Bogotá, UTC-5\nMotivo: ${MOTIVO}`,
      });
      const derivada: { id_reserva: string }[] = await ds.query(
        `SELECT id_reserva FROM reserva WHERE codigo_vuelo = $1 AND id_reserva_origen = $2`,
        [m.n1.codigo, m.ra.id],
      );
      expect(derivada).toHaveLength(1);
      const tiquetes: { id_tiquete: string }[] = await ds.query(
        `SELECT id_tiquete FROM tiquete WHERE id_reserva = $1`,
        [derivada[0].id_reserva],
      );
      expect(tiquetes).toHaveLength(2);
      const antes = await saldo(m.tarjetaA);
      const pagina = await obtener(derivada[0].id_reserva, m.tokenA).expect(
        200,
      );
      expect((pagina.body as Pagina).tarjeta.ultimos4).toBe(
        await ultimos4(m.tarjetaA),
      );
      const r = await confirmar(
        derivada[0].id_reserva,
        { soluciones: reembolsarTodo(tiquetes.map((t) => t.id_tiquete)) },
        m.tokenA,
      ).expect(200);
      expect((r.body as Resultado).totalReembolsado).toBe('257250');
      expect(Number(await saldo(m.tarjetaA)) - Number(antes)).toBe(257250);
      const mov: { id_tarjeta: string }[] = await ds.query(
        `SELECT id_tarjeta FROM movimiento_financiero
         WHERE tipo = 'REINTEGRO' AND id_reserva = $1`,
        [derivada[0].id_reserva],
      );
      expect(mov).toHaveLength(2);
      expect(mov.every((x) => x.id_tarjeta === m.tarjetaA)).toBe(true);
      // El T original (en la reserva de origen) no vuelve a resolverse.
      const otra = await confirmar(
        m.ra.id,
        { soluciones: reembolsarTodo(m.ra.idsTiquete) },
        m.tokenA,
      ).expect(409);
      expect(codigoError(otra)).toBe('SOLUCION_NO_DISPONIBLE');
    });

    it('F3.5: la reserva con un menor se resuelve con la misma solución y el mismo vuelo para todos: una sola reserva nueva', async () => {
      const m = await montar();
      const c = await cliente();
      const adulto = await crearViajero(ds);
      const menor = await crearViajero(ds, {
        fechaNacimiento: `${new Date().getUTCFullYear() - 9}-01-01`,
      });
      const rm = await crearReserva(ds, {
        codigoVuelo: m.v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: await crearTarjeta(ds, c, 1_000_000),
        idsViajero: [adulto, menor],
        tiquetes: [{ clase: Clase.PRIMERA }, { clase: Clase.ECONOMICA }],
      });
      const r = await confirmar(
        rm.id,
        {
          soluciones: rm.idsTiquete.map((idTiquete) => ({
            idTiquete,
            tipo: 'REPROGRAMAR',
            codigoVueloNuevo: m.n1.codigo,
          })),
        },
        firmarToken(c),
      ).expect(200);
      expect((r.body as Resultado).reservasNuevas).toHaveLength(1);
      const tiquetes: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM tiquete t JOIN reserva r ON r.id_reserva = t.id_reserva
         WHERE r.id_reserva_origen = $1`,
        [rm.id],
      );
      expect(Number(tiquetes[0].n)).toBe(2);
    });
  });

  describe('POST: un error no cambia nada ni envía correos (F3.4, F3.6, B2.5)', () => {
    const sinCambios = async (
      m: Montaje,
      cuerpo: Record<string, unknown>,
      estado: number,
      codigo: string,
      idReserva?: string,
      token?: string,
    ) => {
      const antes = await foto();
      const r = await confirmar(
        idReserva ?? m.ra.id,
        cuerpo,
        token ?? m.tokenA,
      ).expect(estado);
      expect(codigoError(r)).toBe(codigo);
      expect(await foto()).toBe(antes);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
      return r;
    };

    it('F3.6 (B2.5): un vuelo nuevo sin cupo (también por una venta posterior a la carga): 409 CUPO_INSUFICIENTE con el vuelo y la clase', async () => {
      const m = await montar();
      await llenar(m.n1.codigo, Clase.ECONOMICA, 124); // queda 1 libre; se piden 2
      const r = await sinCambios(
        m,
        { soluciones: completa(m) },
        409,
        'CUPO_INSUFICIENTE',
      );
      expect(errores(r)).toEqual([
        {
          campo: `vuelo:${m.n1.codigo}:ECONOMICA`,
          mensaje: `El vuelo ${m.n1.codigo} tiene 1 cupo libre en económica y elegiste 2.`,
        },
      ]);
      expect((r.body as CuerpoError).mensaje).toBe(
        `El vuelo ${m.n1.codigo} tiene 1 cupo libre en económica y elegiste 2.`,
      );
      // Reembolsar siempre es posible (CU-13 exc. 3).
      await confirmar(
        m.ra.id,
        { soluciones: reembolsarTodo(m.ra.idsTiquete) },
        m.tokenA,
      ).expect(200);
    });

    it('F3.6: un candidato que ya no sirve (inexistente, cancelado, cerrado o con la acción que no corresponde): 400 en la solución', async () => {
      const m = await montar();
      const cancelado = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(8),
        estado: EstadoVuelo.CANCELADO,
      });
      const cerrado = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enHoras(0.5),
      });
      const [t1, t2, t3] = m.ra.idsTiquete;
      const soluciones: Solucion[] = [
        { idTiquete: t1, tipo: 'REPROGRAMAR', codigoVueloNuevo: 999999 },
        {
          idTiquete: t2,
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: cancelado.codigo,
        },
        { idTiquete: t3, tipo: 'REPROGRAMAR', codigoVueloNuevo: m.n2.codigo },
      ];
      const r = await sinCambios(m, { soluciones }, 400, 'VALIDACION');
      expect(errores(r).map((e) => e.campo)).toEqual([
        'soluciones[0]',
        'soluciones[1]',
        'soluciones[2]',
      ]);
      expect(errores(r)[2].mensaje).toBe(
        `El vuelo ${m.n2.codigo} no tiene la misma ruta: usa «Reubicar».`,
      );
      const r2 = await sinCambios(
        m,
        {
          soluciones: [
            {
              idTiquete: t1,
              tipo: 'REPROGRAMAR',
              codigoVueloNuevo: cerrado.codigo,
            },
            { idTiquete: t2, tipo: 'REINTEGRAR' },
            { idTiquete: t3, tipo: 'REINTEGRAR' },
          ],
        },
        400,
        'VALIDACION',
      );
      expect(errores(r2)[0]).toEqual({
        campo: 'soluciones[0]',
        mensaje: `El vuelo ${cerrado.codigo} no está disponible como alternativa para este tiquete.`,
      });
    });

    it('F3.5: una reserva con un menor con soluciones distintas: 400 en la reserva', async () => {
      const m = await montar();
      const c = await cliente();
      const adulto = await crearViajero(ds);
      const menor = await crearViajero(ds, {
        fechaNacimiento: `${new Date().getUTCFullYear() - 9}-01-01`,
      });
      const rm = await crearReserva(ds, {
        codigoVuelo: m.v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: await crearTarjeta(ds, c, 1_000_000),
        idsViajero: [adulto, menor],
        tiquetes: [{ clase: Clase.PRIMERA }, { clase: Clase.ECONOMICA }],
      });
      const r = await sinCambios(
        m,
        {
          soluciones: [
            { idTiquete: rm.idsTiquete[0], tipo: 'REINTEGRAR' },
            {
              idTiquete: rm.idsTiquete[1],
              tipo: 'REPROGRAMAR',
              codigoVueloNuevo: m.n1.codigo,
            },
          ],
        },
        400,
        'VALIDACION',
        rm.id,
        firmarToken(c),
      );
      expect(errores(r)).toEqual([
        {
          campo: 'reserva',
          mensaje: `Tu reserva ${rm.codigo} incluye un menor: todos sus tiquetes deben tener la misma solución y el mismo vuelo.`,
        },
      ]);
    });

    it('RF-20: el comprador pasaría de 5 tiquetes en el vuelo nuevo: 400', async () => {
      const m = await montar();
      await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.PAGADA,
        tiquetes: Array.from({ length: 4 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const r = await sinCambios(
        m,
        { soluciones: completa(m) },
        400,
        'VALIDACION',
      );
      expect(errores(r).map((e) => e.campo)).toEqual([
        'soluciones[0]',
        'soluciones[1]',
      ]);
      expect(errores(r)[0].mensaje).toBe(
        `Ya tendrías más de 5 tiquetes en el vuelo ${m.n1.codigo}.`,
      );
    });

    it('J4 (E4.7): el mismo documento ya tiene un tiquete activo de otro cliente en el vuelo nuevo: 400', async () => {
      const m = await montar();
      const doc: { tipo_documento: string; documento: string }[] =
        await ds.query(
          `SELECT v.tipo_documento, v.documento FROM tiquete t
           JOIN viajero v ON v.id_viajero = t.id_viajero WHERE t.id_tiquete = $1`,
          [m.ra.idsTiquete[0]],
        );
      const otro = await cliente('otro@correo.co');
      const viajero = await crearViajero(ds, {
        tipoDocumento: doc[0].tipo_documento,
        documento: doc[0].documento,
        idCliente: otro,
      });
      await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: otro,
        estado: EstadoReserva.PAGADA,
        idsViajero: [viajero],
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await sinCambios(
        m,
        { soluciones: completa(m) },
        400,
        'VALIDACION',
      );
      expect(errores(r)).toEqual([
        {
          campo: 'soluciones[0]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ]);
    });

    it('F3.4: una solución incompleta o con el tiquete de otra reserva: 400 «Elige la solución de todos los viajeros.»', async () => {
      const m = await montar();
      const mensaje = {
        campo: 'soluciones',
        mensaje: 'Elige la solución de todos los viajeros.',
      };
      // Falta un viajero.
      const incompleta = await sinCambios(
        m,
        { soluciones: reembolsarTodo(m.ra.idsTiquete.slice(1)) },
        400,
        'VALIDACION',
      );
      expect(errores(incompleta)).toEqual([mensaje]);
      // El tiquete de otra reserva en lugar de uno propio (antes: «tiquete ajeno»).
      const ajeno = await sinCambios(
        m,
        {
          soluciones: reembolsarTodo([
            ...m.ra.idsTiquete.slice(1),
            m.rb.idsTiquete[0],
          ]),
        },
        400,
        'VALIDACION',
      );
      expect(errores(ajeno)).toEqual([mensaje]);
      // Uno que no existe.
      await sinCambios(
        m,
        {
          soluciones: reembolsarTodo([
            ...m.ra.idsTiquete.slice(1),
            '11111111-1111-4111-8111-111111111111',
          ]),
        },
        400,
        'VALIDACION',
      );
      // Uno de sobra.
      await sinCambios(
        m,
        {
          soluciones: reembolsarTodo([...m.ra.idsTiquete, m.rb.idsTiquete[0]]),
        },
        400,
        'VALIDACION',
      );
    });

    it('cuerpo mal formado: 400 con los campos, sin cambiar nada', async () => {
      const m = await montar();
      const [t1, t2] = m.ra.idsTiquete;
      const casos: [Record<string, unknown>, string][] = [
        [{}, 'soluciones'],
        [{ soluciones: [] }, 'soluciones'],
        [{ soluciones: 'x' }, 'soluciones'],
        [
          {
            soluciones: [
              { idTiquete: t1, tipo: 'REINTEGRAR' },
              { idTiquete: t1, tipo: 'REINTEGRAR' },
            ],
          },
          'soluciones',
        ],
        [
          {
            soluciones: [
              { idTiquete: t1, tipo: 'REINTEGRAR', codigoVueloNuevo: 5 },
            ],
          },
          'soluciones.0.codigoVueloNuevo',
        ],
        [
          { soluciones: [{ idTiquete: t1, tipo: 'REPROGRAMAR' }] },
          'soluciones.0.codigoVueloNuevo',
        ],
        [
          { soluciones: [{ idTiquete: t2, tipo: 'ELIMINAR' }] },
          'soluciones.0.tipo',
        ],
        [
          { soluciones: [{ idTiquete: 'no-es-uuid', tipo: 'REINTEGRAR' }] },
          'soluciones.0.idTiquete',
        ],
        [{ soluciones: reembolsarTodo(m.ra.idsTiquete), otro: 1 }, 'otro'],
      ];
      for (const [cuerpo, campo] of casos) {
        const antes = await foto();
        const r = await confirmar(m.ra.id, cuerpo, m.tokenA).expect(400);
        expect(errores(r).map((e) => e.campo)).toContain(campo);
        expect(await foto()).toBe(antes);
      }
    });

    it('más de 5 soluciones (antes, más de 250 resoluciones): 400', async () => {
      const m = await montar();
      const lista = Array.from({ length: 6 }, (_, i) => ({
        idTiquete: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        tipo: 'REINTEGRAR',
      }));
      const r = await confirmar(
        m.ra.id,
        { soluciones: lista },
        m.tokenA,
      ).expect(400);
      expect(errores(r).map((e) => e.campo)).toContain('soluciones');
    });

    it('K7: otro cliente 404, administrador y root 403, visitante 401; la reserva sigue pendiente', async () => {
      const m = await montar();
      const cuerpo = { soluciones: reembolsarTodo(m.ra.idsTiquete) };
      await confirmar(m.ra.id, cuerpo, m.tokenB).expect(404);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      await confirmar(m.ra.id, cuerpo, firmarToken(admin.id)).expect(403);
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      await confirmar(m.ra.id, cuerpo, firmarToken(root.id)).expect(403);
      await http()
        .post(`/api/reservas/${m.ra.id}/solucion`)
        .send(cuerpo)
        .expect(401);
      await confirmar('no-es-uuid', cuerpo, m.tokenA).expect(404);
      const sinPagar = await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await confirmar(
        sinPagar.id,
        { soluciones: reembolsarTodo(sinPagar.idsTiquete) },
        m.tokenA,
      ).expect(404);
      const resoluciones: unknown[] = await ds.query(
        `SELECT 1 FROM resolucion_afectacion`,
      );
      expect(resoluciones).toHaveLength(0);
    });
  });

  describe('F5.3: correo con la solución (E8, V12)', () => {
    /** Comprador con tres viajeros (uno con su mismo correo, en mayúsculas). */
    const montarCorreos = async () => {
      const v = await vueloCancelado(enDias(5));
      const n1 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(6),
      });
      const a = await cliente('comprador@correo.co');
      const tarjeta = await crearTarjeta(ds, a, 1_000_000, { tipo: 'DEBITO' });
      const vMisma = await crearViajero(ds, {
        nombres: 'Ana',
        correo: 'COMPRADOR@correo.co',
      });
      const vOtro = await crearViajero(ds, {
        nombres: 'Beto',
        correo: 'beto@correo.co',
      });
      const vReembolso = await crearViajero(ds, {
        nombres: 'Carla',
        correo: 'carla@correo.co',
      });
      const ra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [vMisma, vOtro, vReembolso],
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 100000 },
          { clase: Clase.PRIMERA, precioPagado: 300000 },
          { clase: Clase.ECONOMICA, precioPagado: 157250 },
        ],
      });
      const soluciones: Solucion[] = [
        {
          idTiquete: ra.idsTiquete[0],
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: n1.codigo,
        },
        {
          idTiquete: ra.idsTiquete[1],
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: n1.codigo,
        },
        { idTiquete: ra.idsTiquete[2], tipo: 'REINTEGRAR' },
      ];
      return {
        v,
        n1,
        ra,
        soluciones,
        token: firmarToken(a),
        ultimos4: await ultimos4(tarjeta),
      };
    };

    it('F5.3: comprador (uno por reserva, con todo y la tarjeta), viajero con otro correo (sin tarjeta) y el viajero con el correo del comprador sin correo aparte', async () => {
      const m = await montarCorreos();
      await confirmar(m.ra.id, { soluciones: m.soluciones }, m.token).expect(
        200,
      );
      await correo.esperarPendientes();

      expect(
        correo
          .correosEnMemoria()
          .map((c) => c.para)
          .sort(),
      ).toEqual(
        ['comprador@correo.co', 'beto@correo.co', 'carla@correo.co'].sort(),
      );

      const comprador = para('comprador@correo.co');
      expect(comprador).toHaveLength(1);
      expect(comprador[0].html).toContain(MOTIVO);
      expect(comprador[0].html).toContain(m.ra.codigo);
      expect(comprador[0].html).toContain('reprogramado');
      expect(comprador[0].html).toContain(`vuelo ${m.n1.codigo}`);
      expect(comprador[0].html).toMatch(/Código de la reserva nueva: R\d{6,}/);
      expect(comprador[0].html).toContain('reintegro de $157.250');
      expect(comprador[0].html).toContain(`•••• ${m.ultimos4}`);
      expect(comprador[0].html).toContain('Ana Pérez (económica)');
      expect(comprador[0].html).toContain('Beto Pérez (primera clase)');
      expect(comprador[0].html).toContain('Carla Pérez (económica)');
      expect(comprador[0].html).toMatch(/UTC-5/);

      const beto = para('beto@correo.co')[0];
      expect(beto.html).toContain(MOTIVO);
      expect(beto.html).toContain('Beto Pérez (primera clase)');
      expect(beto.html).toMatch(/Código de la reserva nueva: R\d{6,}/);
      expect(beto.html).not.toContain('Ana Pérez (');
      expect(beto.html).not.toContain('••••');

      const carla = para('carla@correo.co')[0];
      expect(carla.html).toContain('reintegro de $157.250');
      expect(carla.html).not.toContain('••••');
      expect(carla.html).not.toContain('tarjeta');
    });

    it('F5.3: si la solución falla no sale ningún correo', async () => {
      const m = await montarCorreos();
      await llenar(m.n1.codigo, Clase.ECONOMICA, 125);
      await confirmar(m.ra.id, { soluciones: m.soluciones }, m.token).expect(
        409,
      );
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('F5.5: un fallo del envío no deshace la solución', async () => {
      const m = await montarCorreos();
      jest.spyOn(correo, 'enviar').mockImplementation(() => {
        throw new Error('proveedor caído');
      });
      try {
        await confirmar(m.ra.id, { soluciones: m.soluciones }, m.token).expect(
          200,
        );
      } finally {
        jest.restoreAllMocks();
      }
      const resoluciones: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM resolucion_afectacion`,
      );
      expect(Number(resoluciones[0].n)).toBe(3);
    });
  });

  describe('Dato de apoyo: lo que la fábrica deja y la página lee', () => {
    it('una reserva resuelta con la fábrica deja de ser pendiente (GET 409)', async () => {
      const m = await montar();
      await resolverTiquetes(ds, m.rb.id, { tipo: 'REINTEGRAR' });
      const r = await obtener(m.rb.id, m.tokenB).expect(409);
      expect(codigoError(r)).toBe('SOLUCION_NO_DISPONIBLE');
    });
  });
});
