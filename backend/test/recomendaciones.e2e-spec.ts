import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CorreoService } from '../src/correo/correo.service';
import { RecomendacionesDto } from '../src/recomendaciones/dto/recomendaciones.dto';
import { SeccionRecomendacionesDto } from '../src/recomendaciones/dto/seccion-recomendaciones.dto';
import { RecomendacionesService } from '../src/recomendaciones/recomendaciones.service';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearCliente,
  crearItemCarrito,
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { ocuparCupos } from './utilidades/reservas-prueba';

const DIA = 24 * 3_600_000;
const en = (dias: number) => new Date(Date.now() + dias * DIA);
const haceHoras = (horas: number) => new Date(Date.now() - horas * 3_600_000);

const comoRecomendaciones = (r: { body: unknown }) =>
  r.body as RecomendacionesDto;
const comoSeccion = (r: { body: unknown }) =>
  r.body as SeccionRecomendacionesDto;

describe('Recomendaciones del cliente (e2e, HU-27)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let servicio: RecomendacionesService;
  let cliente: { id: string };
  let token: string;

  const post = (ruta: string, tok = token) =>
    request(app.getHttpServer())
      .post(`/api/recomendaciones/${ruta}`)
      .set('Authorization', `Bearer ${tok}`);
  const abrir = async () =>
    comoRecomendaciones(await post('apertura').expect(200));
  const actualizar = async () =>
    comoRecomendaciones(await post('actualizacion').expect(200));
  const aviso = async () =>
    (
      (
        await request(app.getHttpServer())
          .get('/api/recomendaciones/aviso')
          .set('Authorization', `Bearer ${token}`)
          .expect(200)
      ).body as { aviso: boolean }
    ).aviso;

  const busqueda = async (
    criterios: Record<string, string>,
    idCliente = cliente.id,
    horas = 1,
  ): Promise<void> => {
    await ds.query(
      `INSERT INTO busqueda (id_cliente, criterios, fecha_hora)
       VALUES ($1, $2::jsonb, $3)`,
      [idCliente, JSON.stringify(criterios), haceHoras(horas)],
    );
  };
  const ciudad = async (nombre: string) =>
    (await ciudadPorNombre(ds, nombre)).id;
  const pagada = (
    idCliente: string,
    codigoVuelo: number,
    estado = EstadoReserva.PAGADA,
  ) => crearReserva(ds, { idCliente, codigoVuelo, estado, tiquetes: [] });
  const filas = async (tabla: string) =>
    Number(
      (
        await ds.query<{ n: string }[]>(
          `SELECT count(*) AS n FROM ${tabla} WHERE ${tabla === 'recomendacion' ? 'id_cliente = $1' : '$1::text IS NOT NULL'}`,
          [cliente.id],
        )
      )[0].n,
    );
  const fechaCalculo = async () =>
    (
      await ds.query<{ f: Date | null }[]>(
        `SELECT fecha_calculo_recomendacion AS f FROM cliente WHERE id_cliente = $1`,
        [cliente.id],
      )
    )[0].f;
  const codigos = (d: RecomendacionesDto | SeccionRecomendacionesDto) =>
    d.vuelos.map((v) => v.codigo);

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
    servicio = app.get(RecomendacionesService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    cliente = await crearCuenta(ds);
    token = firmarToken(cliente.id);
  });

  /** Cliente con una compra pasada a Cartagena y búsquedas con origen Pereira. */
  async function sembrarHistorial() {
    const pereira = await ciudad('Pereira');
    const pasado = await crearVuelo(ds, {
      origen: 'Pereira',
      destino: 'Cartagena',
      salida: en(-3),
    });
    await pagada(cliente.id, pasado.codigo);
    await busqueda({ origen: pereira });
    await busqueda({ origen: pereira });
    return pereira;
  }

  describe('cálculo y orden (criterio 1)', () => {
    it('puntúa con RC1 (la búsqueda de hace 100 días y lo que no cuenta no suman), con P1a y orden por puntaje', async () => {
      const pereira = await sembrarHistorial();
      await busqueda({ origen: pereira }, cliente.id, 100 * 24);
      // Ruido que no cuenta: compra cancelada, reserva vencida y compra de un vuelo CANCELADO.
      const cali = await crearVuelo(ds, { origen: 'Cali', destino: 'Bogotá' });
      await pagada(cliente.id, cali.codigo, EstadoReserva.CANCELADA);
      await crearReserva(ds, {
        idCliente: cliente.id,
        codigoVuelo: cali.codigo,
        estado: EstadoReserva.VENCIDA,
        tiquetes: [],
      });
      const cancelado = await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Bogotá',
        estado: EstadoVuelo.CANCELADO,
      });
      await pagada(cliente.id, cancelado.codigo);

      // A: compra origen 2 + destino 3 + búsquedas con origen 2 = 7 (sale a los 5 días).
      const a = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Cartagena',
        salida: en(5),
      });
      // C: compra destino 3 + promoción 1 = 4 (sin la promoción tendría 3 y quedaría último).
      const c = await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Cartagena',
        salida: en(7),
      });
      await crearPromocion(ds, c.codigo, 20);
      // B: compra con origen 2 + búsquedas con origen 2 = 4 (la de hace 100 días no suma: serían 5).
      const b = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
        salida: en(8),
      });
      // B2 empata con B y con C en 4: manda la salida más cercana.
      const b2 = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Bogotá',
        salida: en(3),
      });
      // Sin puntaje: ni con promoción (P1a) se recomienda.
      const sin = await crearVuelo(ds, { origen: 'Cali', destino: 'Medellín' });
      await crearPromocion(ds, sin.codigo, 50);

      const r = await abrir();
      expect(r.estado).toBe('CON_VUELOS');
      expect(codigos(r)).toEqual([a.codigo, b2.codigo, c.codigo, b.codigo]);
      expect(JSON.stringify(r)).not.toMatch(/puntaje|motivo/);
      const guardados: { codigo_vuelo: number; puntaje: number }[] =
        await ds.query(
          `SELECT codigo_vuelo, puntaje FROM recomendacion_vuelo ORDER BY puntaje DESC, codigo_vuelo`,
        );
      expect(guardados.map((g) => Number(g.puntaje))).toEqual([7, 4, 4, 4]);
    });

    it('guarda como máximo 6 vuelos', async () => {
      await sembrarHistorial();
      for (let i = 1; i <= 8; i++) {
        await crearVuelo(ds, {
          origen: 'Pereira',
          destino: 'Medellín',
          salida: en(i),
        });
      }
      const r = await abrir();
      expect(r.vuelos).toHaveLength(6);
      expect(await filas('recomendacion_vuelo')).toBe(6);
    });

    it('la forma de cada vuelo es la del destacado más la clase, sin puntaje', async () => {
      await sembrarHistorial();
      const v = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
      });
      await crearPromocion(ds, v.codigo, 10);
      const r = await abrir();
      expect(r.vuelos[0]).toMatchObject({
        codigo: v.codigo,
        origen: 'Pereira',
        destino: 'Medellín',
        claseDesde: Clase.ECONOMICA,
        costoDesde: 100000,
        promocion: 10,
        precioDesde: 90000,
      });
      expect(r.vuelos[0].salida).toMatchObject({ ciudad: 'Pereira' });
      expect(typeof r.vuelos[0].imagenUrl).toBe('string');
      expect(Object.keys(r.vuelos[0]).sort()).toEqual(
        [
          'claseDesde',
          'codigo',
          'costoDesde',
          'destino',
          'imagenUrl',
          'origen',
          'precioDesde',
          'promocion',
          'salida',
          'tipo',
        ].sort(),
      );
    });

    it('«Desde» es primera cuando la económica está agotada (D6)', async () => {
      await sembrarHistorial();
      const v = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
      });
      await ocuparCupos(
        ds,
        v.codigo,
        Clase.ECONOMICA,
        125,
        await crearCliente(ds),
      );
      const [vuelo] = (await abrir()).vuelos;
      expect(vuelo).toMatchObject({
        codigo: v.codigo,
        claseDesde: Clase.PRIMERA,
        costoDesde: 200000,
      });
    });

    it('una búsqueda del chatbot no se guarda ni suma (RV12)', async () => {
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Bogotá' });
      await request(app.getHttpServer())
        .post('/api/chatbot/mensajes')
        .set('Authorization', `Bearer ${token}`)
        .send({ texto: 'vuelos de Pereira a Bogotá' })
        .expect(200);
      const r = await abrir();
      expect(r.estado).toBe('SIN_HISTORIAL');
    });
  });

  describe('exclusiones (criterio 2)', () => {
    it('no recomienda el vuelo con reserva vigente, la ruta comprada, el agotado ni el que sale en 50 minutos', async () => {
      const pereira = await ciudad('Pereira');
      await busqueda({ origen: pereira });
      // Compra PAGADA Pereira → Bogotá que aún no sale: excluye el vuelo y la ruta.
      const comprado = await crearVuelo(ds, { destino: 'Bogotá' });
      await pagada(cliente.id, comprado.codigo);
      const b = await crearVuelo(ds, { destino: 'Bogotá', salida: en(4) });
      // A: reserva RESERVADA vigente.
      const a = await crearVuelo(ds, { destino: 'Medellín', salida: en(3) });
      await crearReserva(ds, {
        idCliente: cliente.id,
        codigoVuelo: a.codigo,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: en(1),
        tiquetes: [],
      });
      // C: agotado en las dos clases.
      const c = await crearVuelo(ds, { destino: 'Cali', salida: en(3) });
      const otro = await crearCliente(ds);
      await ocuparCupos(ds, c.codigo, Clase.ECONOMICA, 125, otro);
      await ocuparCupos(ds, c.codigo, Clase.PRIMERA, 25, otro);
      // D: nacional que sale en 50 min (ventas cerradas, U2).
      const d = await crearVuelo(ds, {
        destino: 'Cartagena',
        salida: new Date(Date.now() + 50 * 60_000),
      });
      // Ítem en el carrito (D2).
      const carrito = await crearVuelo(ds, {
        destino: 'Barranquilla',
        salida: en(3),
      });
      await crearItemCarrito(ds, {
        codigoVuelo: carrito.codigo,
        idCliente: cliente.id,
      });
      // E: el único válido.
      const e = await crearVuelo(ds, { destino: 'Santa Marta', salida: en(5) });

      const r = await abrir();
      expect(codigos(r)).toEqual([e.codigo]);
      for (const x of [comprado, a, b, c, d, carrito]) {
        expect(codigos(r)).not.toContain(x.codigo);
      }
    });
  });

  describe('abrir y actualizar (criterios 3 y 4)', () => {
    it('con la fecha nula calcula, guarda vista y actualiza la fecha; con menos de 24 h no recalcula; con 24 h o más sí', async () => {
      await sembrarHistorial();
      const uno = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
      });
      expect(await fechaCalculo()).toBeNull();

      const primera = await abrir();
      expect(codigos(primera)).toEqual([uno.codigo]);
      expect(primera.nueva).toBe(true);
      const f1 = await fechaCalculo();
      expect(f1).not.toBeNull();
      const guardada: { vista: boolean }[] = await ds.query(
        `SELECT vista FROM recomendacion WHERE id_cliente = $1`,
        [cliente.id],
      );
      expect(guardada).toEqual([{ vista: true }]);

      // Menos de 24 h: no recalcula, muestra la guardada y deja la fecha igual.
      const dos = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
        salida: en(3),
      });
      const segunda = await abrir();
      expect(codigos(segunda)).toEqual([uno.codigo]);
      expect(segunda.nueva).toBe(false);
      expect(await fechaCalculo()).toEqual(f1);

      // 24 h o más: recalcula y guarda la nueva.
      await ds.query(
        `UPDATE cliente SET fecha_calculo_recomendacion = $2 WHERE id_cliente = $1`,
        [cliente.id, haceHoras(24)],
      );
      const tercera = await abrir();
      expect(new Set(codigos(tercera))).toEqual(
        new Set([uno.codigo, dos.codigo]),
      );
      expect(tercera.nueva).toBe(true);
      expect(await filas('recomendacion')).toBe(2);
      expect((await fechaCalculo())!.getTime()).toBeGreaterThan(f1!.getTime());
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('«Actualizar» fuerza el cálculo: sin vuelo nuevo no guarda otra; con uno nuevo, sí', async () => {
      await sembrarHistorial();
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Medellín' });
      await abrir();
      await ds.query(
        `UPDATE cliente SET fecha_calculo_recomendacion = $2 WHERE id_cliente = $1`,
        [cliente.id, haceHoras(1)],
      );
      const antes = await fechaCalculo();

      const sinNada = await actualizar();
      expect(sinNada.nueva).toBe(false);
      expect(sinNada.vuelos).toHaveLength(1);
      expect(await filas('recomendacion')).toBe(1);
      expect((await fechaCalculo())!.getTime()).toBeGreaterThan(
        antes!.getTime(),
      );

      const nuevo = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
        salida: en(3),
      });
      const conNuevo = await actualizar();
      expect(conNuevo.nueva).toBe(true);
      expect(codigos(conNuevo)).toContain(nuevo.codigo);
      expect(await filas('recomendacion')).toBe(2);
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });
  });

  describe('sin historial y sin vuelos válidos (criterio 5)', () => {
    it('SIN_HISTORIAL: no guarda nada, aunque haya vuelos', async () => {
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Medellín' });
      const r = await abrir();
      expect(r).toEqual({ estado: 'SIN_HISTORIAL', vuelos: [], nueva: false });
      expect(await filas('recomendacion')).toBe(0);
      expect(await fechaCalculo()).not.toBeNull();
    });

    it('una búsqueda de hace más de 90 días no es historial', async () => {
      await busqueda({ origen: await ciudad('Pereira') }, cliente.id, 91 * 24);
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Medellín' });
      expect((await abrir()).estado).toBe('SIN_HISTORIAL');
    });

    it('SIN_VUELOS cuando el vuelo guardado se cancela; un vuelo no válido nunca se muestra', async () => {
      await sembrarHistorial();
      const v = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
      });
      expect(codigos(await abrir())).toEqual([v.codigo]);
      await ds.query(
        `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      const r = await abrir();
      expect(r).toEqual({ estado: 'SIN_VUELOS', vuelos: [], nueva: false });
    });

    it('P2a: si el cliente compra uno de los recomendados, desaparece; una ruta comprada también', async () => {
      await sembrarHistorial();
      const a = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
      });
      const b = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Cali',
        salida: en(3),
      });
      expect(new Set(codigos(await abrir()))).toEqual(
        new Set([a.codigo, b.codigo]),
      );
      await pagada(cliente.id, a.codigo);
      expect(codigos(await abrir())).toEqual([b.codigo]);
    });
  });

  describe('aviso y sección (criterio 6)', () => {
    async function recomendacionSinVer() {
      await sembrarHistorial();
      const v = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Medellín',
      });
      await servicio.calcularParaCliente(cliente.id, {
        forzar: false,
        vista: false,
      });
      return v;
    }

    it('el aviso es verdadero hasta que se ve; GET /aviso no la marca', async () => {
      await recomendacionSinVer();
      expect(await aviso()).toBe(true);
      expect(await aviso()).toBe(true);
      await abrir();
      expect(await aviso()).toBe(false);
    });

    it('la sección conserva el aviso de esa visita y marca vista; la siguiente ya no avisa', async () => {
      const v = await recomendacionSinVer();
      const primera = comoSeccion(await post('seccion').expect(200));
      expect(primera.aviso).toBe(true);
      expect(codigos(primera)).toEqual([v.codigo]);
      expect(await aviso()).toBe(false);
      const segunda = comoSeccion(await post('seccion').expect(200));
      expect(segunda.aviso).toBe(false);
      expect(codigos(segunda)).toEqual([v.codigo]);
    });

    it('sin vuelos válidos no hay aviso y la sección no marca vista', async () => {
      const v = await recomendacionSinVer();
      await ds.query(
        `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      expect(await aviso()).toBe(false);
      expect(comoSeccion(await post('seccion').expect(200))).toEqual({
        aviso: false,
        vuelos: [],
      });
      const filasVista: { vista: boolean }[] = await ds.query(
        `SELECT vista FROM recomendacion WHERE id_cliente = $1`,
        [cliente.id],
      );
      expect(filasVista).toEqual([{ vista: false }]);
    });

    it('la sección no calcula', async () => {
      await sembrarHistorial();
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Medellín' });
      expect(comoSeccion(await post('seccion').expect(200))).toEqual({
        aviso: false,
        vuelos: [],
      });
      expect(await fechaCalculo()).toBeNull();
    });

    it.each([
      ['POST', 'apertura'],
      ['POST', 'actualizacion'],
      ['POST', 'seccion'],
      ['GET', 'aviso'],
    ])(
      '%s /recomendaciones/%s: visitante 401; administrador y root 403',
      async (metodo, ruta) => {
        const enviar = (tok?: string) => {
          const base = request(app.getHttpServer());
          const r =
            metodo === 'GET'
              ? base.get(`/api/recomendaciones/${ruta}`)
              : base.post(`/api/recomendaciones/${ruta}`);
          return tok ? r.set('Authorization', `Bearer ${tok}`) : r;
        };
        await enviar().expect(401);
        for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
          const cuenta = await crearCuenta(ds, {
            tipo,
            datosPersonales: tipo === TipoUsuario.ADMINISTRADOR,
            usuario:
              tipo === TipoUsuario.ROOT ? `root${Date.now()}` : undefined,
          });
          await enviar(firmarToken(cuenta.id)).expect(403);
        }
      },
    );
  });

  describe('concurrencia', () => {
    it('dos aperturas simultáneas con la fecha nula dejan una sola recomendación', async () => {
      await sembrarHistorial();
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Medellín' });
      const barrera = await bloquearFila(
        ds,
        `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
        [cliente.id],
      );
      let respuestas;
      try {
        const lanzar = () => post('apertura').then((r) => r);
        const a = lanzar();
        const b = lanzar();
        await esperarBloqueados(ds, 2);
        await barrera.soltar();
        respuestas = await Promise.all([a, b]);
      } finally {
        await barrera.soltar();
      }
      expect(respuestas.map((r) => r.status)).toEqual([200, 200]);
      expect(await filas('recomendacion')).toBe(1);
      expect(await filas('recomendacion_vuelo')).toBe(1);
      for (const r of respuestas) {
        expect(comoRecomendaciones(r).estado).toBe('CON_VUELOS');
      }
    });
  });
});
