import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { aInstante } from '../src/vuelos/dominio/hora-vuelo';
import type {
  Accion,
  Bloque,
  RespuestaChatbotDto,
} from '../src/chatbot/dto/respuesta-chatbot.dto';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearCliente,
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const dentroDe = (ms: number) => new Date(Date.now() + ms);

/** Fecha AAAA-MM-DD de hoy en Colombia más `dias`. */
function fechaRelativa(dias: number): string {
  const [a, m, d] = hoyEnColombia().split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}
/** `AAAA-MM-DD` → `dd/mm/aaaa`. */
const comoEscrita = (iso: string) => iso.split('-').reverse().join('/');

const comoRespuesta = (r: { body: unknown }) => r.body as RespuestaChatbotDto;
const comoError = (r: { body: unknown }) => r.body as CuerpoError;

/**
 * Lo que el navegador devuelve de la respuesta: el paso y los ids de las
 * ciudades (la respuesta trae `{ id, nombre }`; la petición, solo el id).
 */
function contexto(b: RespuestaChatbotDto['busqueda']) {
  return {
    paso: b?.paso,
    origen: b?.origen?.id,
    destino: b?.destino?.id,
  };
}

function plano(bloques: Bloque[]): string[] {
  return bloques.flatMap((b) =>
    b.tipo === 'PARRAFO'
      ? [b.partes.map((p) => p.texto).join('')]
      : b.elementos.map((e) => e.map((p) => p.texto).join('')),
  );
}
const destinos = (acciones: Accion[]) =>
  acciones.map((a) => (a.tipo === 'ENLACE' ? a.destino : a.tipo));

describe('Chatbot (e2e, HU-26)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const enviar = (cuerpo: unknown, token?: string) => {
    const r = request(app.getHttpServer()).post('/api/chatbot/mensajes');
    return (token ? r.set('Authorization', `Bearer ${token}`) : r).send(
      cuerpo as object,
    );
  };
  const filasBusqueda = async (idCliente: string) =>
    Number(
      (
        await ds.query<{ n: string }[]>(
          `SELECT count(*) AS n FROM busqueda WHERE id_cliente = $1`,
          [idCliente],
        )
      )[0].n,
    );
  const vender = async (codigoVuelo: number, clase: Clase, cantidad: number) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente: await crearCliente(ds),
      estado: EstadoReserva.PAGADA,
      tiquetes: Array.from({ length: cantidad }, () => ({ clase })),
    });
  /** Un vuelo Pereira → Bogotá a las 10:00 locales del día indicado. */
  const vueloEl = async (iso: string) =>
    crearVuelo(ds, {
      salida: aInstante(iso, '10:00', 'America/Bogota') as Date,
    });

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  describe('botones (criterio 2)', () => {
    it('los 5 botones responden 200 con su tema y «Volver al menú»', async () => {
      const esperado = {
        RESERVAR_Y_COMPRAR: 'RESERVAR',
        PROMOCIONES: 'PROMOCIONES',
        PLAZOS: 'PLAZOS',
        PAGOS: 'PAGOS_TARJETA',
      };
      for (const [boton, tema] of Object.entries(esperado)) {
        const r = await enviar({ boton }).expect(200);
        const cuerpo = comoRespuesta(r);
        expect(cuerpo.tema).toBe(tema);
        expect(cuerpo.bloques.length).toBeGreaterThan(0);
        expect(destinos(cuerpo.acciones).at(-1)).toBe('VOLVER_AL_MENU');
        expect(cuerpo.busqueda).toBeNull();
        expect(cuerpo.vuelos).toEqual([]);
      }
    });

    it('«Buscar vuelos» pregunta el origen y deja el paso ORIGEN', async () => {
      const r = comoRespuesta(
        await enviar({ boton: 'BUSCAR_VUELOS' }).expect(200),
      );
      expect(r.tema).toBe('BUSCAR_VUELOS');
      expect(plano(r.bloques)).toEqual(['¿Desde qué ciudad sales?']);
      expect(r.busqueda).toEqual({ paso: 'ORIGEN' });
    });

    it('«Plazos y límites» informa las cifras de las constantes', async () => {
      const r = comoRespuesta(await enviar({ boton: 'PLAZOS' }).expect(200));
      expect(plano(r.bloques)).toEqual([
        'La reserva vale 24 horas, o hasta el cierre de ventas si llega antes.',
        'Las ventas cierran 1 hora antes de la salida en vuelos nacionales y 3 horas antes en internacionales.',
        'Máximo 5 tiquetes por cliente en cada vuelo.',
        'El check-in abre 24 horas antes y cierra 1 hora antes (nacional) o 3 horas antes (internacional).',
        'Una compra se puede cancelar hasta 1 hora antes de la salida.',
      ]);
    });

    it('el enlace cambia con el rol: cliente a Mis viajes y visitante a Buscar vuelos', async () => {
      const cuenta = await crearCuenta(ds);
      const cliente = comoRespuesta(
        await enviar({ boton: 'PLAZOS' }, firmarToken(cuenta.id)).expect(200),
      );
      const visitante = comoRespuesta(
        await enviar({ boton: 'PLAZOS' }).expect(200),
      );
      expect(destinos(cliente.acciones)).toEqual([
        'MIS_VIAJES',
        'VOLVER_AL_MENU',
      ]);
      expect(destinos(visitante.acciones)).toEqual([
        'BUSCAR_VUELOS',
        'VOLVER_AL_MENU',
      ]);
      expect(cliente.bloques).toEqual(visitante.bloques);
    });

    it('«Pagos» del visitante manda a iniciar sesión o registrarse', async () => {
      const r = comoRespuesta(await enviar({ boton: 'PAGOS' }).expect(200));
      expect(destinos(r.acciones)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
      expect(plano(r.bloques).at(-1)).toBe(
        'Para verlo, inicia sesión o regístrate.',
      );
    });
  });

  describe('texto libre (criterio 3)', () => {
    it('con mayúsculas y tildes o sin ellas responde igual que el botón', async () => {
      const boton = comoRespuesta(
        await enviar({ boton: 'PLAZOS' }).expect(200),
      );
      for (const texto of [
        '¿CUÁNTO dura una reserva?',
        'cuanto dura una reserva',
        '   Cuánto DURA una reserva  ',
      ]) {
        const r = comoRespuesta(await enviar({ texto }).expect(200));
        expect(r.tema).toBe('PLAZOS');
        expect(r.bloques).toEqual(boton.bloques);
        expect(r.acciones).toEqual(boton.acciones);
      }
    });

    it('no devuelve el texto del usuario como HTML ni lo repite en un tema', async () => {
      const r = comoRespuesta(
        await enviar({ texto: '<script>alert(1)</script> hola' }).expect(200),
      );
      expect(JSON.stringify(r)).not.toContain('<script>');
    });

    it('un saludo termina con los botones del menú', async () => {
      const r = comoRespuesta(await enviar({ texto: 'Hola' }).expect(200));
      expect(r.tema).toBe('SALUDO');
      expect(destinos(r.acciones)).toEqual(['MENU']);
    });
  });

  describe('fuera de alcance (criterio 4)', () => {
    const lista =
      'Eso no lo puedo hacer. Puedo ayudarte con: Buscar vuelos, Cómo reservar y comprar, Promociones, Plazos y límites y Pagos.';
    const frases = [
      'quiero cambiar mi silla',
      '¿hasta cuándo puedo cancelar?',
      'cuándo abre el check-in',
      'asdf qwerty',
    ];

    it('el visitante (sin token) recibe «Iniciar sesión», «Registrarse» y «Volver al menú»', async () => {
      for (const texto of frases) {
        const r = comoRespuesta(await enviar({ texto }).expect(200));
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
        expect(plano(r.bloques)).toEqual([
          lista,
          'Para lo demás, escríbele a un administrador. Para hacerlo, inicia sesión o regístrate.',
        ]);
        expect(destinos(r.acciones)).toEqual([
          'INICIAR_SESION',
          'REGISTRARSE',
          'VOLVER_AL_MENU',
        ]);
      }
    });

    it('el cliente recibe la burbuja de mensajes y solo «Volver al menú»', async () => {
      const cuenta = await crearCuenta(ds);
      for (const texto of frases) {
        const r = comoRespuesta(
          await enviar({ texto }, firmarToken(cuenta.id)).expect(200),
        );
        expect(plano(r.bloques)).toEqual([
          lista,
          'Para lo demás, escríbele a un administrador con la burbuja de mensajes.',
        ]);
        expect(destinos(r.acciones)).toEqual(['VOLVER_AL_MENU']);
      }
    });

    it('un administrador y el root reciben la variante del visitante, nunca 401 ni 403', async () => {
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      for (const id of [admin.id, root.id]) {
        const r = comoRespuesta(
          await enviar({ texto: 'asdf' }, firmarToken(id)).expect(200),
        );
        expect(destinos(r.acciones)).toEqual([
          'INICIAR_SESION',
          'REGISTRARSE',
          'VOLVER_AL_MENU',
        ]);
      }
    });

    it('un token inválido o vencido se trata como visitante', async () => {
      const cuenta = await crearCuenta(ds);
      for (const token of [
        'no-es-un-token',
        firmarToken(cuenta.id, { secreto: 'otro-secreto' }),
        firmarToken(cuenta.id, { exp: Math.floor(Date.now() / 1000) - 60 }),
      ]) {
        const r = comoRespuesta(
          await enviar({ texto: 'asdf' }, token).expect(200),
        );
        expect(destinos(r.acciones)).toContain('INICIAR_SESION');
      }
    });
  });

  describe('búsqueda guiada (criterio 5)', () => {
    it('recorre ORIGEN, DESTINO y «Omitir fecha» y muestra hasta 5 vuelos válidos por salida', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const validos: { codigo: number; dias: number }[] = [];
      for (const dias of [8, 3, 6, 2, 7, 4, 5]) {
        const v = await crearVuelo(ds, { salida: dentroDe(dias * DIA) });
        validos.push({ codigo: v.codigo, dias });
      }
      // Estos nunca deben salir.
      await crearVuelo(ds, {
        salida: dentroDe(DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      await crearVuelo(ds, { salida: dentroDe(59 * MIN) }); // dentro del cierre de ventas
      const agotado = await crearVuelo(ds, { salida: dentroDe(DIA) });
      await vender(agotado.codigo, Clase.ECONOMICA, 125);
      await vender(agotado.codigo, Clase.PRIMERA, 25);
      await crearVuelo(ds, { destino: 'Cali', salida: dentroDe(DIA) });

      const inicio = comoRespuesta(
        await enviar({ boton: 'BUSCAR_VUELOS' }, token).expect(200),
      );
      expect(inicio.busqueda).toEqual({ paso: 'ORIGEN' });

      const origen = comoRespuesta(
        await enviar(
          { texto: 'pereira', busqueda: contexto(inicio.busqueda) },
          token,
        ).expect(200),
      );
      expect(plano(origen.bloques)).toEqual(['¿A qué ciudad vas?']);
      expect(origen.busqueda).toMatchObject({
        paso: 'DESTINO',
        origen: { nombre: 'Pereira' },
      });

      const destino = comoRespuesta(
        await enviar(
          { texto: 'Bogotá', busqueda: contexto(origen.busqueda) },
          token,
        ).expect(200),
      );
      expect(destino.busqueda).toMatchObject({
        paso: 'FECHA',
        origen: { nombre: 'Pereira' },
        destino: { nombre: 'Bogotá' },
      });
      expect(destinos(destino.acciones)).toEqual(['OMITIR_FECHA']);

      const resultado = comoRespuesta(
        await enviar(
          { omitirFecha: true, busqueda: contexto(destino.busqueda) },
          token,
        ).expect(200),
      );
      expect(plano(resultado.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Bogotá (hasta 5):',
      ]);
      expect(resultado.busqueda).toBeNull();
      expect(destinos(resultado.acciones)).toEqual(['VOLVER_AL_MENU']);
      expect(resultado.vuelos).toHaveLength(5);
      // Los 5 de salida más próxima, ordenados por salida.
      const esperados = [...validos]
        .sort((a, b) => a.dias - b.dias)
        .slice(0, 5)
        .map((v) => v.codigo);
      expect(resultado.vuelos.map((v) => v.codigo)).toEqual(esperados);
      for (const v of resultado.vuelos) {
        expect(Object.keys(v).sort()).toEqual([
          'codigo',
          'destino',
          'origen',
          'precioDesde',
          'salida',
          'tipo',
        ]);
        expect(v).toMatchObject({
          tipo: 'NACIONAL',
          origen: 'Pereira',
          destino: 'Bogotá',
          precioDesde: 100000,
        });
        expect(v.salida.zona).toBe('UTC-5');
      }
    });

    it('«precio desde» lleva la promoción vigente', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await crearPromocion(ds, v.codigo, 20);
      const r = comoRespuesta(
        await enviar({ texto: 'vuelos de Pereira a Bogotá' }).expect(200),
      );
      expect(r.vuelos).toHaveLength(1);
      expect(r.vuelos[0].precioDesde).toBe(80000);
    });

    it('«precio desde» es el de primera cuando económica no tiene cupo', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await vender(v.codigo, Clase.ECONOMICA, 125);
      const r = comoRespuesta(
        await enviar({ texto: 'vuelos de Pereira a Bogotá' }).expect(200),
      );
      expect(r.vuelos[0].precioDesde).toBe(200000);
    });

    it('con fecha muestra solo los vuelos de ese día (hora local del origen)', async () => {
      const dia = fechaRelativa(10);
      const buscado = await vueloEl(dia);
      await vueloEl(fechaRelativa(11));
      await vueloEl(fechaRelativa(9));
      const inicio = comoRespuesta(
        await enviar({ boton: 'BUSCAR_VUELOS' }).expect(200),
      );
      const origen = comoRespuesta(
        await enviar({
          texto: 'Pereira',
          busqueda: contexto(inicio.busqueda),
        }).expect(200),
      );
      const destino = comoRespuesta(
        await enviar({
          texto: 'Bogotá',
          busqueda: contexto(origen.busqueda),
        }).expect(200),
      );
      const r = comoRespuesta(
        await enviar({
          texto: comoEscrita(dia),
          busqueda: contexto(destino.busqueda),
        }).expect(200),
      );
      expect(r.vuelos.map((v) => v.codigo)).toEqual([buscado.codigo]);
      expect(plano(r.bloques)).toEqual([
        `Encontré estos vuelos de Pereira a Bogotá el ${comoEscrita(dia)} (hasta 5):`,
      ]);
    });

    it('una ciudad desconocida y un destino igual al origen se rechazan y se repite el paso', async () => {
      const desconocida = comoRespuesta(
        await enviar({ texto: 'Narnia', busqueda: { paso: 'ORIGEN' } }).expect(
          200,
        ),
      );
      expect(plano(desconocida.bloques)).toEqual([
        'No encontré la ciudad «Narnia». Escríbela de nuevo o elige una de las sugerencias.',
      ]);
      expect(desconocida.busqueda).toEqual({ paso: 'ORIGEN' });

      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const igual = comoRespuesta(
        await enviar({
          texto: 'Pereira',
          busqueda: { paso: 'DESTINO', origen: pereira.id },
        }).expect(200),
      );
      expect(plano(igual.bloques)).toEqual([
        'El destino debe ser distinto del origen.',
      ]);
      expect(igual.busqueda).toEqual({
        paso: 'DESTINO',
        origen: { id: pereira.id, nombre: 'Pereira' },
      });
    });

    it('una fecha inválida, pasada o lejana repite el paso FECHA', async () => {
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const busqueda = {
        paso: 'FECHA',
        origen: pereira.id,
        destino: bogota.id,
      };
      const casos: [string, string][] = [
        ['31/02/2027', 'No entendí la fecha'],
        [comoEscrita(fechaRelativa(-1)), 'Esa fecha ya pasó'],
        [
          comoEscrita(fechaRelativa(366)),
          'La fecha debe estar entre hoy y dentro de 365 días.',
        ],
      ];
      for (const [texto, inicio] of casos) {
        const r = comoRespuesta(await enviar({ texto, busqueda }).expect(200));
        expect(plano(r.bloques)[0]).toContain(inicio);
        expect(r.busqueda?.paso).toBe('FECHA');
        expect(destinos(r.acciones)).toEqual(['OMITIR_FECHA']);
      }
    });

    it('un tema o una exclusión en mitad de la búsqueda la abandona', async () => {
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const busqueda = { paso: 'DESTINO', origen: pereira.id };
      const tema = comoRespuesta(
        await enviar({ texto: 'promociones', busqueda }).expect(200),
      );
      expect(tema.tema).toBe('PROMOCIONES');
      expect(tema.busqueda).toBeNull();
      const excepcion = comoRespuesta(
        await enviar({ texto: 'quiero cancelar', busqueda }).expect(200),
      );
      expect(excepcion.tema).toBe('FUERA_DE_ALCANCE');
      expect(excepcion.busqueda).toBeNull();
    });
  });

  describe('atajo, sin resultados y sin registro (criterio 6)', () => {
    it('«vuelos de Pereira a Madrid» busca de inmediato en cualquier paso', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Madrid',
        salida: dentroDe(3 * DIA),
      });
      const cali = await ciudadPorNombre(ds, 'Cali');
      for (const busqueda of [
        undefined,
        { paso: 'ORIGEN' },
        { paso: 'DESTINO', origen: cali.id },
      ]) {
        const r = comoRespuesta(
          await enviar({
            texto: 'vuelos de Pereira a Madrid',
            busqueda,
          }).expect(200),
        );
        expect(r.vuelos.map((x) => x.codigo)).toEqual([v.codigo]);
        expect(r.vuelos[0]).toMatchObject({
          tipo: 'INTERNACIONAL',
          destino: 'Madrid',
        });
        expect(r.busqueda).toBeNull();
      }
    });

    it('«Quiero vuelos de …» y una frase con exclusión', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Pereira',
        destino: 'Madrid',
        salida: dentroDe(3 * DIA),
      });
      const r = comoRespuesta(
        await enviar({
          texto: 'Quiero vuelos de Pereira a Madrid, por favor',
        }).expect(200),
      );
      expect(r.vuelos).toEqual([]);
      const ok = comoRespuesta(
        await enviar({ texto: 'Quiero vuelos de Pereira a Madrid' }).expect(
          200,
        ),
      );
      expect(ok.vuelos.map((x) => x.codigo)).toEqual([v.codigo]);
      const excepcion = comoRespuesta(
        await enviar({
          texto: 'quiero cancelar mi vuelo de Pereira a Madrid',
        }).expect(200),
      );
      expect(excepcion.tema).toBe('FUERA_DE_ALCANCE');
      expect(excepcion.vuelos).toEqual([]);
    });

    it('con una fecha en la frase busca ese día', async () => {
      const dia = fechaRelativa(12);
      const buscado = await vueloEl(dia);
      await vueloEl(fechaRelativa(13));
      const r = comoRespuesta(
        await enviar({
          texto: `VUELOS DE PEREIRA A BOGOTA EL ${comoEscrita(dia)}`,
        }).expect(200),
      );
      expect(r.vuelos.map((x) => x.codigo)).toEqual([buscado.codigo]);
    });

    it('con ciudades de varias palabras', async () => {
      const v = await crearVuelo(ds, {
        origen: 'San José del Guaviare',
        destino: 'Bogotá',
        salida: dentroDe(2 * DIA),
      });
      const r = comoRespuesta(
        await enviar({ texto: 'de San José del Guaviare a Bogotá' }).expect(
          200,
        ),
      );
      expect(r.vuelos.map((x) => x.codigo)).toEqual([v.codigo]);
    });

    it('una fecha inválida en el atajo deja el paso en FECHA con las dos ciudades', async () => {
      const r = comoRespuesta(
        await enviar({ texto: 'de Pereira a Madrid el 31/02/2027' }).expect(
          200,
        ),
      );
      expect(r.busqueda).toMatchObject({
        paso: 'FECHA',
        origen: { nombre: 'Pereira' },
        destino: { nombre: 'Madrid' },
      });
      expect(plano(r.bloques)[0]).toContain('No entendí la fecha');
    });

    it('sin vuelos ofrece «Buscar otros vuelos» y «Volver al menú»', async () => {
      const r = comoRespuesta(
        await enviar({ texto: 'vuelos de Cali a Madrid' }).expect(200),
      );
      expect(plano(r.bloques)).toEqual([
        'No encontré vuelos de Cali a Madrid por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.',
      ]);
      expect(destinos(r.acciones)).toEqual([
        'BUSCAR_DE_NUEVO',
        'VOLVER_AL_MENU',
      ]);
      expect(r.vuelos).toEqual([]);
    });

    it('sin vuelos ese día lo dice con la fecha', async () => {
      await vueloEl(fechaRelativa(5));
      const dia = fechaRelativa(6);
      const r = comoRespuesta(
        await enviar({
          texto: `de Pereira a Bogotá el ${comoEscrita(dia)}`,
        }).expect(200),
      );
      expect(plano(r.bloques)[0]).toContain(
        `No encontré vuelos de Pereira a Bogotá el ${comoEscrita(dia)} por ahora.`,
      );
    });

    it('RV12: la búsqueda del chatbot de un cliente con sesión no guarda nada en BUSQUEDA (con control)', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      expect(await filasBusqueda(cuenta.id)).toBe(0);

      // Búsqueda guiada completa, con «Omitir fecha» y con fecha.
      const guiada = { paso: 'FECHA', origen: pereira.id, destino: bogota.id };
      const a = comoRespuesta(
        await enviar({ omitirFecha: true, busqueda: guiada }, token).expect(
          200,
        ),
      );
      expect(a.vuelos).toHaveLength(1);
      const b = comoRespuesta(
        await enviar(
          { texto: comoEscrita(fechaRelativa(2)), busqueda: guiada },
          token,
        ).expect(200),
      );
      expect(b.tema).toBe('BUSQUEDA');
      // Atajo, con y sin fecha.
      const c = comoRespuesta(
        await enviar({ texto: 'vuelos de Pereira a Bogotá' }, token).expect(
          200,
        ),
      );
      expect(c.vuelos).toHaveLength(1);
      await enviar({ texto: 'vuelos de Pereira a Bogotá hoy' }, token).expect(
        200,
      );
      expect(await filasBusqueda(cuenta.id)).toBe(0);

      // Control: la búsqueda pública del mismo cliente sí guarda una fila.
      await request(app.getHttpServer())
        .get('/api/vuelos')
        .query({ origen: pereira.id, destino: bogota.id })
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(await filasBusqueda(cuenta.id)).toBe(1);
    });
  });

  describe('errores 400 (criterio 7, plan §4.1)', () => {
    const verificar = (
      r: { status: number; body: unknown },
      campo: string,
      mensaje?: string,
    ) => {
      expect(r.status).toBe(400);
      const e = comoError(r);
      expect(e).toMatchObject({ estadoHttp: 400, codigo: 'VALIDACION' });
      expect(e.errores?.map((x) => x.campo)).toContain(campo);
      if (mensaje) {
        expect(e.errores).toContainEqual({ campo, mensaje });
      }
    };

    it('texto vacío o solo espacios', async () => {
      for (const texto of ['', '   ']) {
        verificar(
          await enviar({ texto }),
          'texto',
          'Escribe un mensaje antes de enviar.',
        );
      }
    });

    it('más de 300 caracteres (también con emojis) y exactamente 300', async () => {
      for (const texto of ['a'.repeat(301), '😀'.repeat(301)]) {
        verificar(
          await enviar({ texto }),
          'texto',
          'El mensaje no puede pasar de 300 caracteres.',
        );
      }
      await enviar({ texto: 'a'.repeat(300) }).expect(200);
      await enviar({ texto: '😀'.repeat(300) }).expect(200);
    });

    it('ninguno o más de uno entre boton, texto y omitirFecha', async () => {
      verificar(await enviar({}), 'boton');
      verificar(await enviar({ boton: 'PAGOS', texto: 'hola' }), 'boton');
      verificar(await enviar({ texto: 'hola', omitirFecha: true }), 'boton');
    });

    it('un botón desconocido y campos no declarados', async () => {
      verificar(
        await enviar({ boton: 'BORRAR' }),
        'boton',
        'El botón no es válido.',
      );
      verificar(
        await enviar({ texto: 'hola', esCliente: true }),
        'esCliente',
        'Este campo no está permitido.',
      );
    });

    it('«Omitir fecha» fuera del paso FECHA', async () => {
      verificar(await enviar({ omitirFecha: true }), 'omitirFecha');
      verificar(
        await enviar({ omitirFecha: true, busqueda: { paso: 'ORIGEN' } }),
        'omitirFecha',
      );
    });

    it('un paso sin las ciudades que exige o con una ciudad que no es UUID', async () => {
      verificar(
        await enviar({ texto: 'Cali', busqueda: { paso: 'DESTINO' } }),
        'busqueda.origen',
      );
      verificar(
        await enviar({
          texto: 'Cali',
          busqueda: { paso: 'DESTINO', origen: 'x' },
        }),
        'busqueda.origen',
        'Elige una ciudad válida.',
      );
      verificar(
        await enviar({ texto: 'Cali', busqueda: { paso: 'FIN' } }),
        'busqueda.paso',
      );
    });

    it('una ciudad que no existe y origen igual a destino', async () => {
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      verificar(
        await enviar({
          texto: 'Cali',
          busqueda: {
            paso: 'DESTINO',
            origen: '99999999-9999-4999-8999-999999999999',
          },
        }),
        'busqueda.origen',
        'La ciudad no existe.',
      );
      verificar(
        await enviar({
          texto: 'hoy',
          busqueda: { paso: 'FECHA', origen: pereira.id, destino: pereira.id },
        }),
        'busqueda.destino',
        'El destino debe ser distinto del origen.',
      );
    });
  });

  it('no escribe en ninguna tabla: la cuenta de BUSQUEDA queda igual con visitante y con cliente', async () => {
    const cuenta = await crearCuenta(ds);
    await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    await enviar({ texto: 'vuelos de Pereira a Bogotá' }).expect(200);
    await enviar(
      { texto: 'vuelos de Pereira a Bogotá' },
      firmarToken(cuenta.id),
    ).expect(200);
    const total: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM busqueda`,
    );
    expect(Number(total[0].n)).toBe(0);
  });
});
