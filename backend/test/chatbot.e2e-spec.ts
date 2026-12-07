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
      'quiero mi pasabordo',
      'asdf qwerty',
    ];

    it('el visitante (sin token) recibe «Iniciar sesión», «Registrarse» y «Volver al menú»', async () => {
      for (const texto of frases) {
        const r = comoRespuesta(await enviar({ texto }).expect(200));
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
        expect(plano(r.bloques)).toEqual([
          lista,
          'Para lo demás, escríbele a un administrador. Para hacerlo, inicia sesión o regístrate.',
          'También te explico el check-in y las cancelaciones.',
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
          'También te explico el check-in y las cancelaciones.',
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
        'Encontré estos vuelos de Pereira a Bogotá:',
      ]);
      expect(resultado.busqueda).toBeNull();
      expect(destinos(resultado.acciones)).toEqual([
        'VER_TODOS',
        'VOLVER_AL_MENU',
      ]);
      expect(resultado.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: {
          origen: destino.busqueda?.origen?.id,
          destino: destino.busqueda?.destino?.id,
        },
      });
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
        `Encontré estos vuelos de Pereira a Bogotá el ${comoEscrita(dia)}:`,
      ]);
    });

    it('en FECHA acepta la fecha con filtros de hora', async () => {
      const dia = fechaRelativa(12);
      const mañana = await vueloEl(dia);
      const tarde = await crearVuelo(ds, {
        salida: aInstante(dia, '15:00', 'America/Bogota') as Date,
      });
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const r = comoRespuesta(
        await enviar({
          texto: `el ${comoEscrita(dia)} después de las 12 pm`,
          busqueda: { paso: 'FECHA', origen: pereira.id, destino: bogota.id },
        }).expect(200),
      );
      expect(r.vuelos.map((v) => v.codigo)).toEqual([tarde.codigo]);
      expect(r.vuelos.map((v) => v.codigo)).not.toContain(mañana.codigo);
      expect(plano(r.bloques)).toEqual([
        `Encontré estos vuelos de Pereira a Bogotá el ${comoEscrita(dia)}:`,
        'Con: salida desde las 12:00.',
      ]);
      expect(r.busqueda).toBeNull();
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
        await enviar({ texto: 'quiero cambiar mi silla', busqueda }).expect(
          200,
        ),
      );
      expect(excepcion.tema).toBe('FUERA_DE_ALCANCE');
      expect(excepcion.busqueda).toBeNull();
      const cancelar = comoRespuesta(
        await enviar({ texto: 'quiero cancelar', busqueda }).expect(200),
      );
      expect(cancelar.tema).toBe('CANCELACIONES');
      expect(cancelar.busqueda).toBeNull();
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
      // Lo que no entiende («por favor») se ignora y busca igual.
      expect(r.vuelos.map((x) => x.codigo)).toEqual([v.codigo]);
      const ok = comoRespuesta(
        await enviar({ texto: 'Quiero vuelos de Pereira a Madrid' }).expect(
          200,
        ),
      );
      expect(ok.vuelos.map((x) => x.codigo)).toEqual([v.codigo]);
      const excepcion = comoRespuesta(
        await enviar({
          texto: 'quiero mi pasabordo de Pereira a Madrid',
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

  describe('búsqueda en texto libre', () => {
    const buscarTexto = async (texto: string, token?: string) =>
      comoRespuesta(await enviar({ texto }, token).expect(200));
    const codigos = (r: RespuestaChatbotDto) => r.vuelos.map((v) => v.codigo);
    const enHora = (iso: string, hora: string) =>
      aInstante(iso, hora, 'America/Bogota') as Date;

    it('filtra por hora de salida en la zona del origen y describe lo buscado', async () => {
      const dia = fechaRelativa(10);
      const temprano = await crearVuelo(ds, { salida: enHora(dia, '07:00') });
      const medio = await crearVuelo(ds, { salida: enHora(dia, '15:00') });
      const noche = await crearVuelo(ds, { salida: enHora(dia, '21:30') });

      const r = await buscarTexto(
        `vuelos de Pereira a Bogotá el ${comoEscrita(dia)} entre las 2 y las 5`,
      );
      expect(codigos(r)).toEqual([medio.codigo]);
      expect(plano(r.bloques)).toEqual([
        `Encontré estos vuelos de Pereira a Bogotá el ${comoEscrita(dia)}:`,
        'Con: salida de 14:00 a 17:00.',
      ]);

      const franja = await buscarTexto(
        `vuelos a Bogotá el ${comoEscrita(dia)} de noche`,
      );
      expect(codigos(franja)).toEqual([noche.codigo]);
      const antes = await buscarTexto(
        `vuelos a Bogotá el ${comoEscrita(dia)} antes de las 10`,
      );
      expect(codigos(antes)).toEqual([temprano.codigo]);
    });

    it('filtra por precio y ordena por precio con «barato»', async () => {
      const caro = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        costoEconomica: 300000,
        costoPrimera: 600000,
      });
      const barato = await crearVuelo(ds, {
        salida: dentroDe(4 * DIA),
        costoEconomica: 100000,
        costoPrimera: 200000,
      });
      const medio = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        costoEconomica: 200000,
        costoPrimera: 400000,
      });

      expect(
        codigos(await buscarTexto('vuelos a Bogotá por menos de 250.000')),
      ).toEqual([medio.codigo, barato.codigo]);
      expect(
        codigos(await buscarTexto('vuelos a Bogotá desde $150.000')),
      ).toEqual([caro.codigo, medio.codigo]);
      expect(
        codigos(await buscarTexto('vuelos a Bogotá entre 150 y 250 mil')),
      ).toEqual([medio.codigo]);
      const ordenados = await buscarTexto('vuelos baratos de Pereira a Bogotá');
      expect(codigos(ordenados)).toEqual([
        barato.codigo,
        medio.codigo,
        caro.codigo,
      ]);
      expect(plano(ordenados.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Bogotá:',
        'Con: primero los más baratos.',
      ]);
    });

    it('filtra por tipo, por código y por clase', async () => {
      const nacional = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const internacional = await crearVuelo(ds, {
        destino: 'Madrid',
        salida: dentroDe(3 * DIA),
      });
      expect(
        codigos(await buscarTexto('vuelos internacionales desde Pereira')),
      ).toEqual([internacional.codigo]);
      expect(
        codigos(await buscarTexto('vuelos nacionales desde Pereira')),
      ).toEqual([nacional.codigo]);
      expect(
        codigos(await buscarTexto(`vuelo ${internacional.codigo}`)),
      ).toEqual([internacional.codigo]);
      expect(codigos(await buscarTexto(`#${nacional.codigo}`))).toEqual([
        nacional.codigo,
      ]);
      const primera = await buscarTexto('vuelos nacionales en primera');
      expect(codigos(primera)).toEqual([nacional.codigo]);
      // «Desde $…» sigue siendo el precio de económica aunque pida primera.
      expect(primera.vuelos[0].precioDesde).toBe(100000);
      expect(plano(primera.bloques)).toEqual([
        'Encontré estos vuelos:',
        'Con: Primera · Nacional.',
      ]);
    });

    it('«Ver todos» lleva los criterios con los ids de las ciudades', async () => {
      const dia = fechaRelativa(10);
      await crearVuelo(ds, { salida: enHora(dia, '15:00') });
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const r = await buscarTexto(
        `vuelos de Pereira a Bogotá el ${comoEscrita(dia)} entre las 2 y las 5 hasta $500.000 en primera nacional`,
      );
      expect(r.acciones).toEqual([
        {
          tipo: 'VER_TODOS',
          criterios: {
            origen: pereira.id,
            destino: bogota.id,
            fechaDesde: dia,
            fechaHasta: dia,
            horaDesde: '14:00',
            horaHasta: '17:00',
            precioMaximo: 500000,
            clase: 'PRIMERA',
            tipo: 'NACIONAL',
          },
        },
        { tipo: 'VOLVER_AL_MENU' },
      ]);
    });

    it('un rango de fechas trae los vuelos de esos días', async () => {
      const a = await vueloEl(fechaRelativa(10));
      const b = await vueloEl(fechaRelativa(12));
      await vueloEl(fechaRelativa(14));
      const r = await buscarTexto(
        `vuelos a Bogotá del ${comoEscrita(fechaRelativa(10)).slice(0, 2)} al ${comoEscrita(fechaRelativa(12)).slice(0, 2)} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(fechaRelativa(12).slice(5, 7)) - 1]}`,
      );
      expect(codigos(r)).toEqual([a.codigo, b.codigo]);
    });

    it('sin resultados dice «con esos filtros» y ofrece buscar de nuevo', async () => {
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const r = await buscarTexto(
        'vuelos de Pereira a Bogotá por menos de 50 mil',
      );
      expect(r.vuelos).toEqual([]);
      expect(plano(r.bloques)).toEqual([
        'No encontré vuelos de Pereira a Bogotá con esos filtros por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.',
      ]);
      expect(destinos(r.acciones)).toEqual([
        'BUSCAR_DE_NUEVO',
        'VOLVER_AL_MENU',
      ]);
    });

    it('una fecha pasada con las dos ciudades pasa al paso FECHA; sin ellas, solo el mensaje', async () => {
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const pasada = comoEscrita(fechaRelativa(-3));
      const conRuta = await buscarTexto(
        `vuelos de Pereira a Bogotá el ${pasada}`,
      );
      expect(plano(conRuta.bloques)[0]).toContain('Esa fecha ya pasó');
      expect(contexto(conRuta.busqueda)).toEqual({
        paso: 'FECHA',
        origen: pereira.id,
        destino: bogota.id,
      });
      expect(destinos(conRuta.acciones)).toEqual(['OMITIR_FECHA']);

      const sinRuta = await buscarTexto(`vuelos a Bogotá el ${pasada}`);
      expect(plano(sinRuta.bloques)[0]).toContain('Esa fecha ya pasó');
      expect(sinRuta.busqueda).toBeNull();
      expect(destinos(sinRuta.acciones)).toEqual(['VOLVER_AL_MENU']);
    });

    it('una frase con intención y datos abandona la búsqueda guiada', async () => {
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const r = comoRespuesta(
        await enviar({
          texto: 'quiero vuelos a Bogotá',
          busqueda: { paso: 'ORIGEN' },
        }).expect(200),
      );
      expect(r.vuelos).toHaveLength(1);
      expect(r.busqueda).toBeNull();
    });

    it('«ida y vuelta» con ruta busca la ida y avisa; sin ruta sigue su tema', async () => {
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const conRuta = await buscarTexto('ida y vuelta de Pereira a Bogotá');
      expect(plano(conRuta.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Bogotá:',
        'Te muestro los vuelos de ida; el regreso lo eliges en Buscar vuelos.',
      ]);
      expect((await buscarTexto('ida y vuelta')).tema).toBe('IDA_Y_VUELTA');
    });

    it.each([
      'vuelos de Pereira a Bogotá y mi pasabordo',
      'vuelos de Pereira a Bogotá y mi silla',
      'mensajes sobre vuelos a Bogotá',
    ])('«%s» no busca: da la excepción', async (texto) => {
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const r = await buscarTexto(texto);
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
      expect(r.vuelos).toEqual([]);
    });

    it('«¿cómo compro tiquetes?» responde el tema, sin buscar', async () => {
      const r = await buscarTexto('¿cómo compro tiquetes?');
      expect(r.tema).not.toBe('BUSQUEDA');
      expect(r.vuelos).toEqual([]);
    });

    it('no guarda la búsqueda ni para un cliente con sesión, con filtros', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const r = await buscarTexto(
        'vuelos de Pereira a Bogotá por menos de 500 mil en la tarde',
        token,
      );
      expect(r.tema).toBe('BUSQUEDA');
      expect(await filasBusqueda(cuenta.id)).toBe(0);
    });
  });

  describe('«Cualquier ciudad» en la búsqueda guiada', () => {
    const CUALQUIER = { id: 'CUALQUIERA', nombre: 'Cualquier ciudad' };
    const paso = async (texto: string, busqueda: unknown) =>
      comoRespuesta(await enviar({ texto, busqueda }).expect(200));

    it('origen concreto y destino «Cualquier ciudad»: busca por el origen', async () => {
      const desdePereira = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
      });
      const desdeCali = await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Bogotá',
        salida: dentroDe(3 * DIA),
      });
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const origen = await paso('Pereira', { paso: 'ORIGEN' });
      const destino = await paso('Cualquier ciudad', contexto(origen.busqueda));
      expect(destino.busqueda).toEqual({
        paso: 'FECHA',
        origen: { id: pereira.id, nombre: 'Pereira' },
        destino: CUALQUIER,
      });
      expect(destinos(destino.acciones)).toEqual(['OMITIR_FECHA']);

      const r = comoRespuesta(
        await enviar({
          omitirFecha: true,
          busqueda: contexto(destino.busqueda),
        }).expect(200),
      );
      expect(r.vuelos.map((v) => v.codigo)).toEqual([desdePereira.codigo]);
      expect(r.vuelos.map((v) => v.codigo)).not.toContain(desdeCali.codigo);
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos desde Pereira:',
      ]);
      expect(r.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: { origen: pereira.id },
      });
    });

    it('origen «Cualquier ciudad» y destino concreto: busca por el destino', async () => {
      const aBogota = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const aMadrid = await crearVuelo(ds, {
        destino: 'Madrid',
        salida: dentroDe(3 * DIA),
      });
      const origen = await paso('cualquiera', { paso: 'ORIGEN' });
      expect(origen.busqueda).toEqual({ paso: 'DESTINO', origen: CUALQUIER });
      const destino = await paso('Madrid', contexto(origen.busqueda));
      expect(destino.busqueda).toMatchObject({
        paso: 'FECHA',
        origen: CUALQUIER,
        destino: { nombre: 'Madrid' },
      });
      expect(destinos(destino.acciones)).toEqual(['OMITIR_FECHA']);
      const r = comoRespuesta(
        await enviar({
          omitirFecha: true,
          busqueda: contexto(destino.busqueda),
        }).expect(200),
      );
      expect(r.vuelos.map((v) => v.codigo)).toEqual([aMadrid.codigo]);
      expect(r.vuelos.map((v) => v.codigo)).not.toContain(aBogota.codigo);
    });

    it('los dos «Cualquier ciudad»: pide la fecha, sin «Omitir fecha», y busca ese día', async () => {
      const dia = fechaRelativa(9);
      const uno = await vueloEl(dia);
      const dos = await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Madrid',
        salida: aInstante(dia, '16:00', 'America/Bogota') as Date,
      });
      await vueloEl(fechaRelativa(10));

      const origen = await paso('Cualquier ciudad', { paso: 'ORIGEN' });
      const destino = await paso('Cualquier ciudad', contexto(origen.busqueda));
      expect(plano(destino.bloques)).toEqual([
        '¿Para qué fecha? Como no elegiste origen ni destino, necesito una.',
      ]);
      expect(destino.busqueda).toEqual({
        paso: 'FECHA',
        origen: CUALQUIER,
        destino: CUALQUIER,
      });
      expect(destino.acciones).toEqual([]);

      const omitir = await paso('omitir', contexto(destino.busqueda));
      expect(plano(omitir.bloques)).toEqual([
        'Necesito una fecha porque no elegiste origen ni destino.',
      ]);
      expect(omitir.busqueda?.paso).toBe('FECHA');
      expect(omitir.acciones).toEqual([]);

      const r = await paso(comoEscrita(dia), contexto(destino.busqueda));
      expect(r.vuelos.map((v) => v.codigo)).toEqual([uno.codigo, dos.codigo]);
      expect(plano(r.bloques)).toEqual([
        `Encontré estos vuelos el ${comoEscrita(dia)}:`,
      ]);
      expect(r.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: { fechaDesde: dia, fechaHasta: dia },
      });
    });

    it('«Omitir fecha» con los dos «Cualquier ciudad» da 400', async () => {
      const r = comoError(
        await enviar({
          omitirFecha: true,
          busqueda: {
            paso: 'FECHA',
            origen: 'CUALQUIERA',
            destino: 'CUALQUIERA',
          },
        }).expect(400),
      );
      expect(r.errores).toEqual([
        {
          campo: 'omitirFecha',
          mensaje: 'Necesito una fecha porque no elegiste origen ni destino.',
        },
      ]);
    });

    it('un valor que no es ciudad ni «CUALQUIERA» da 400', async () => {
      const r = comoError(
        await enviar({
          texto: 'hoy',
          busqueda: { paso: 'DESTINO', origen: 'cualquiera' },
        }).expect(400),
      );
      expect(r.errores).toEqual([
        { campo: 'busqueda.origen', mensaje: 'Elige una ciudad válida.' },
      ]);
    });
  });

  describe('check-in y cancelaciones como temas', () => {
    const cifras = {
      checkin:
        'El check-in abre 24 horas antes de la salida y cierra 1 hora antes en vuelos nacionales y 3 horas antes en internacionales.',
      cancelacion: 'hasta 1 hora antes de la salida: se cancela completa',
    };
    const hablar = async (texto: string, token?: string) =>
      comoRespuesta(await enviar({ texto }, token).expect(200));

    it('el cliente recibe el check-in con «Hacer check-in» y «Ir a Mis viajes»', async () => {
      const cuenta = await crearCuenta(ds);
      for (const frase of [
        '¿cómo hago el check-in?',
        '¿cuándo abre el check-in?',
      ]) {
        const r = await hablar(frase, firmarToken(cuenta.id));
        expect(r.tema).toBe('CHECKIN');
        expect(plano(r.bloques)[0]).toContain(cifras.checkin);
        expect(destinos(r.acciones)).toEqual([
          'CHECK_IN',
          'MIS_VIAJES',
          'VOLVER_AL_MENU',
        ]);
      }
    });

    it('el visitante recibe el check-in y la invitación a iniciar sesión', async () => {
      const r = await hablar('check-in');
      expect(r.tema).toBe('CHECKIN');
      expect(plano(r.bloques).at(-1)).toBe(
        'Para hacerlo desde Mis viajes, inicia sesión o regístrate.',
      );
      expect(destinos(r.acciones)).toEqual([
        'CHECK_IN',
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
    });

    it('cancelaciones: cliente a Mis viajes y visitante a iniciar sesión', async () => {
      const cuenta = await crearCuenta(ds);
      for (const frase of [
        'quiero cancelar mi reserva',
        '¿cómo cancelo mi reserva?',
        'reembolso',
        'plazo para cancelar',
      ]) {
        const cliente = await hablar(frase, firmarToken(cuenta.id));
        expect(cliente.tema).toBe('CANCELACIONES');
        expect(plano(cliente.bloques)[0]).toContain(cifras.cancelacion);
        expect(destinos(cliente.acciones)).toEqual([
          'MIS_VIAJES',
          'VOLVER_AL_MENU',
        ]);
      }
      const visitante = await hablar('devolución');
      expect(visitante.tema).toBe('CANCELACIONES');
      expect(plano(visitante.bloques).at(-1)).toBe(
        'Para verlo, inicia sesión o regístrate.',
      );
      expect(destinos(visitante.acciones)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
    });

    it('con ruta o «mi reserva» responde el tema y no busca', async () => {
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      for (const frase of [
        'cancelar mi vuelo de Pereira a Bogotá',
        'vuelos de Pereira a Bogotá para el check-in',
      ]) {
        const r = await hablar(frase);
        expect(['CANCELACIONES', 'CHECKIN']).toContain(r.tema);
        expect(r.vuelos).toEqual([]);
      }
    });

    it('«silla» sigue en excepción, también dentro de una frase de check-in', async () => {
      const r = await hablar('¿en qué silla voy en el check-in?');
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
    });

    it('el menú explica además el check-in y las cancelaciones', async () => {
      const r = await hablar('menú');
      expect(plano(r.bloques).at(-1)).toBe(
        'También te explico el check-in y las cancelaciones.',
      );
    });

    it('«Plazos y límites» no cambia', async () => {
      const r = comoRespuesta(await enviar({ boton: 'PLAZOS' }).expect(200));
      expect(r.tema).toBe('PLAZOS');
      expect(plano(r.bloques).join(' ')).toContain('check-in abre');
    });
  });
});
