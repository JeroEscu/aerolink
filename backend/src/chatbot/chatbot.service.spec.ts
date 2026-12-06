import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { BusquedaVuelosService } from '../vuelos/busqueda-vuelos.service';
import { CiudadesService } from '../vuelos/ciudades.service';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import {
  BuscarVuelosDto,
  OrdenBusqueda,
} from '../vuelos/dto/buscar-vuelos.dto';
import type {
  PaginaBusquedaDto,
  ResultadoBusquedaDto,
} from '../vuelos/dto/pagina-busqueda.dto';
import { ChatbotService } from './chatbot.service';
import { MensajeChatbotDto } from './dto/mensaje-chatbot.dto';
import type { Bloque, RespuestaChatbotDto } from './dto/respuesta-chatbot.dto';
import { InterpretadorPorReglas } from './dominio/temas';

const ID = {
  pereira: '11111111-1111-4111-8111-111111111111',
  madrid: '22222222-2222-4222-8222-222222222222',
  bogota: '33333333-3333-4333-8333-333333333333',
  sanAndres: '44444444-4444-4444-8444-444444444444',
  guaviare: '55555555-5555-4555-8555-555555555555',
  cali: '66666666-6666-4666-8666-666666666666',
};
const CIUDADES = [
  { id: ID.pereira, nombre: 'Pereira' },
  { id: ID.madrid, nombre: 'Madrid' },
  { id: ID.bogota, nombre: 'Bogotá' },
  { id: ID.sanAndres, nombre: 'San Andrés' },
  { id: ID.guaviare, nombre: 'San José del Guaviare' },
  { id: ID.cali, nombre: 'Cali' },
];
const por = (id: string) => CIUDADES.find((c) => c.id === id)!;

/** 29/11/2026, 10:00 en Colombia. El límite del horizonte es 2027-11-29. */
const AHORA = new Date('2026-11-29T15:00:00Z');

function vuelo(
  codigo: number,
  opciones: {
    cuposEconomica?: number;
    precioEconomica?: number;
    precioPrimera?: number;
  } = {},
): ResultadoBusquedaDto {
  const hora = {
    instante: '2026-12-12T15:00:00.000Z',
    fecha: '12/12/2026',
    hora: '10:00',
    ciudad: 'Pereira',
    zona: 'UTC-5',
  };
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'Pereira',
    destino: 'Bogotá',
    salida: hora,
    llegada: hora,
    duracionMinutos: 60,
    imagenUrl: '/x.jpg',
    promocion: null,
    clases: {
      ECONOMICA: {
        costo: 100000,
        precio: opciones.precioEconomica ?? 90000,
        cupos: opciones.cuposEconomica ?? 10,
      },
      PRIMERA: {
        costo: 200000,
        precio: opciones.precioPrimera ?? 180000,
        cupos: 5,
      },
    },
  };
}

const pagina = (elementos: ResultadoBusquedaDto[]): PaginaBusquedaDto => ({
  elementos,
  total: elementos.length,
  pagina: 1,
  tamano: 5,
});

function plano(bloques: Bloque[]): string[] {
  return bloques.flatMap((b) =>
    b.tipo === 'PARRAFO'
      ? [b.partes.map((p) => p.texto).join('')]
      : b.elementos.map((e) => e.map((p) => p.texto).join('')),
  );
}
const tipos = (r: RespuestaChatbotDto) =>
  r.acciones.map((a) => (a.tipo === 'ENLACE' ? a.destino : a.tipo));

describe('ChatbotService (CU-29, plan 025 §4.2)', () => {
  let buscar: jest.Mock<
    Promise<PaginaBusquedaDto>,
    [BuscarVuelosDto, UsuarioAutenticado | undefined, Date]
  >;
  let listar: jest.Mock;
  let servicio: ChatbotService;

  const responder = (dto: MensajeChatbotDto, esCliente = true) =>
    servicio.responder(dto, esCliente, AHORA);
  const texto = (t: string, busqueda?: MensajeChatbotDto['busqueda']) =>
    responder({ texto: t, busqueda });

  const enOrigen = { paso: 'ORIGEN' } as const;
  const enDestino = { paso: 'DESTINO', origen: ID.pereira } as const;
  const enFecha = {
    paso: 'FECHA',
    origen: ID.pereira,
    destino: ID.bogota,
  } as const;

  beforeEach(() => {
    buscar = jest.fn<
      Promise<PaginaBusquedaDto>,
      [BuscarVuelosDto, UsuarioAutenticado | undefined, Date]
    >();
    buscar.mockResolvedValue(pagina([vuelo(1)]));
    listar = jest.fn().mockResolvedValue(CIUDADES);
    servicio = new ChatbotService(
      { buscar } as unknown as BusquedaVuelosService,
      { listar } as unknown as CiudadesService,
      new InterpretadorPorReglas(),
    );
  });

  describe('botones', () => {
    it('«Buscar vuelos» abre la búsqueda en ORIGEN sin buscar', async () => {
      const r = await responder({ boton: 'BUSCAR_VUELOS' });
      expect(r.tema).toBe('BUSCAR_VUELOS');
      expect(plano(r.bloques)).toEqual(['¿Desde qué ciudad sales?']);
      expect(r.busqueda).toEqual({ paso: 'ORIGEN' });
      expect(r.acciones).toEqual([]);
      expect(r.vuelos).toEqual([]);
      expect(buscar).not.toHaveBeenCalled();
    });

    it.each([
      ['RESERVAR_Y_COMPRAR', 'RESERVAR', ['MIS_VIAJES', 'VOLVER_AL_MENU']],
      ['PROMOCIONES', 'PROMOCIONES', ['PROMOCIONES', 'VOLVER_AL_MENU']],
      ['PLAZOS', 'PLAZOS', ['MIS_VIAJES', 'VOLVER_AL_MENU']],
      ['PAGOS', 'PAGOS_TARJETA', ['BILLETERA', 'VOLVER_AL_MENU']],
    ] as const)(
      '«%s» responde el texto del tema %s',
      async (boton, tema, acciones) => {
        const r = await responder({ boton });
        expect(r.tema).toBe(tema);
        expect(r.bloques.length).toBeGreaterThan(0);
        expect(tipos(r)).toEqual(acciones);
        expect(r.busqueda).toBeNull();
        expect(buscar).not.toHaveBeenCalled();
      },
    );

    it('un botón abandona la búsqueda en curso', async () => {
      const r = await responder({ boton: 'PLAZOS', busqueda: enDestino });
      expect(r.busqueda).toBeNull();
    });

    it('el visitante recibe la variante de sesión en Pagos', async () => {
      const r = await responder({ boton: 'PAGOS' }, false);
      expect(tipos(r)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
    });
  });

  describe('texto libre', () => {
    it('responde el mismo texto que el botón del tema', async () => {
      const boton = await responder({ boton: 'PLAZOS' });
      for (const frase of [
        '¿CUÁNTO dura una reserva?',
        'cuanto dura una reserva',
      ]) {
        const r = await texto(frase);
        expect(r.tema).toBe('PLAZOS');
        expect(r.bloques).toEqual(boton.bloques);
        expect(r.acciones).toEqual(boton.acciones);
      }
    });

    it('una palabra de exclusión da la excepción del cliente', async () => {
      const r = await texto('quiero cambiar mi silla');
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
      expect(plano(r.bloques)[1]).toBe(
        'Para lo demás, escríbele a un administrador con la burbuja de mensajes.',
      );
      expect(tipos(r)).toEqual(['VOLVER_AL_MENU']);
      expect(r.busqueda).toBeNull();
    });

    it('una exclusión gana sobre el atajo dentro de la frase', async () => {
      for (const frase of [
        'quiero mis mensajes de Pereira a Madrid',
        'vuelos de Pereira a Madrid, y mi silla?',
        'cambiar mi pasabordo de Cali a Bogotá',
      ]) {
        const r = await texto(frase);
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
        expect(r.vuelos).toEqual([]);
      }
      expect(buscar).not.toHaveBeenCalled();
    });

    it('la excepción del visitante trae sus acciones', async () => {
      const r = await servicio.responder({ texto: 'mi silla' }, false, AHORA);
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
      expect(tipos(r)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
    });

    it('un texto sin coincidencia da la excepción', async () => {
      const r = await texto('vuelo');
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
    });

    it('«buscar vuelos» reinicia la búsqueda en ORIGEN, aun desde otro paso', async () => {
      const r = await texto('quiero buscar vuelos', enFecha);
      expect(r.tema).toBe('BUSCAR_VUELOS');
      expect(r.busqueda).toEqual({ paso: 'ORIGEN' });
    });

    it('el saludo termina con los botones del menú', async () => {
      const r = await texto('Hola');
      expect(r.tema).toBe('SALUDO');
      expect(tipos(r)).toEqual(['MENU']);
    });

    it('«carrito» cambia de enlace según el rol', async () => {
      expect(tipos(await texto('carrito'))).toEqual([
        'CARRITO',
        'VOLVER_AL_MENU',
      ]);
      const v = await servicio.responder({ texto: 'carrito' }, false, AHORA);
      expect(tipos(v)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
      expect(plano(v.bloques).at(-1)).toBe(
        'Para verlo, inicia sesión o regístrate.',
      );
    });
  });

  describe('check-in y cancelaciones', () => {
    it.each([
      ['¿cómo hago el check-in?', 'CHECKIN'],
      ['quiero cancelar mi reserva', 'CANCELACIONES'],
      ['¿cómo cancelo mi reserva?', 'CANCELACIONES'],
      ['plazo para cancelar', 'CANCELACIONES'],
      ['cancelar mi vuelo de Pereira a Madrid', 'CANCELACIONES'],
      ['reembolso', 'CANCELACIONES'],
      ['vuelos de Pereira a Madrid para el check-in', 'CHECKIN'],
      ['check-in y cancelar', 'CANCELACIONES'],
    ] as const)('«%s» responde %s y no busca', async (frase, tema) => {
      const r = await texto(frase);
      expect(r.tema).toBe(tema);
      expect(r.vuelos).toEqual([]);
      expect(r.busqueda).toBeNull();
      expect(buscar).not.toHaveBeenCalled();
    });

    it('al cliente le ofrece el check-in y Mis viajes; al visitante, iniciar sesión', async () => {
      expect(tipos(await texto('check-in'))).toEqual([
        'CHECK_IN',
        'MIS_VIAJES',
        'VOLVER_AL_MENU',
      ]);
      const v = await servicio.responder({ texto: 'check-in' }, false, AHORA);
      expect(tipos(v)).toEqual([
        'CHECK_IN',
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
      expect(tipos(await texto('cancelar'))).toEqual([
        'MIS_VIAJES',
        'VOLVER_AL_MENU',
      ]);
      const c = await servicio.responder({ texto: 'cancelar' }, false, AHORA);
      expect(tipos(c)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
      expect(plano(c.bloques).at(-1)).toBe(
        'Para verlo, inicia sesión o regístrate.',
      );
    });

    it('abandonan la búsqueda guiada en cualquier paso', async () => {
      for (const busqueda of [enOrigen, enDestino, enFecha]) {
        const r = await texto('quiero cancelar', busqueda);
        expect(r.tema).toBe('CANCELACIONES');
        expect(r.busqueda).toBeNull();
      }
    });

    it('silla, pasabordo y datos propios siguen siendo excepción, aunque traigan ruta', async () => {
      for (const frase of [
        '¿en qué silla voy en el check-in?',
        'mi silla de Pereira a Madrid',
        'mi saldo',
        'mis compras de vuelos a Cali',
      ]) {
        const r = await texto(frase);
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
      }
      expect(buscar).not.toHaveBeenCalled();
    });
  });

  describe('búsqueda guiada', () => {
    it('ORIGEN con una ciudad pasa a DESTINO', async () => {
      const r = await texto('pereira', enOrigen);
      expect(plano(r.bloques)).toEqual(['¿A qué ciudad vas?']);
      expect(r.busqueda).toEqual({ paso: 'DESTINO', origen: por(ID.pereira) });
      expect(buscar).not.toHaveBeenCalled();
    });

    it('compara sin tildes ni mayúsculas', async () => {
      const r = await texto('SAN JOSE DEL GUAVIARE', enOrigen);
      expect(r.busqueda).toEqual({
        paso: 'DESTINO',
        origen: por(ID.guaviare),
      });
    });

    it('ORIGEN con una ciudad desconocida repite el paso', async () => {
      const r = await texto('Narnia', enOrigen);
      expect(plano(r.bloques)).toEqual([
        'No encontré la ciudad «Narnia». Escríbela de nuevo o elige una de las sugerencias.',
      ]);
      expect(r.busqueda).toEqual({ paso: 'ORIGEN' });
      expect(r.tema).toBe('BUSQUEDA');
    });

    it('DESTINO con una ciudad pasa a FECHA, con «Omitir fecha»', async () => {
      const r = await texto('Bogotá', enDestino);
      expect(plano(r.bloques)).toEqual([
        '¿Para qué fecha? Es opcional: si no eliges una, te muestro los próximos vuelos.',
      ]);
      expect(r.busqueda).toEqual({
        paso: 'FECHA',
        origen: por(ID.pereira),
        destino: por(ID.bogota),
      });
      expect(tipos(r)).toEqual(['OMITIR_FECHA']);
      expect(buscar).not.toHaveBeenCalled();
    });

    it('DESTINO igual al origen repite el paso con el mensaje de la búsqueda', async () => {
      const r = await texto('Pereira', enDestino);
      expect(plano(r.bloques)).toEqual([
        'El destino debe ser distinto del origen.',
      ]);
      expect(r.busqueda).toEqual({ paso: 'DESTINO', origen: por(ID.pereira) });
    });

    it('DESTINO desconocido repite el paso con el origen', async () => {
      const r = await texto('xyz', enDestino);
      expect(plano(r.bloques)[0]).toContain('No encontré la ciudad «xyz»');
      expect(r.busqueda).toEqual({ paso: 'DESTINO', origen: por(ID.pereira) });
    });

    it('FECHA con una fecha busca ese día', async () => {
      const r = await texto('12/12/2026', enFecha);
      expect(buscar).toHaveBeenCalledTimes(1);
      expect(buscar.mock.calls[0][0]).toEqual({
        origen: ID.pereira,
        destino: ID.bogota,
        fechaDesde: '2026-12-12',
        fechaHasta: '2026-12-12',
        pasajeros: 1,
        orden: OrdenBusqueda.SALIDA,
        pagina: 1,
        tamano: 5,
      });
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Bogotá el 12/12/2026:',
      ]);
      expect(r.busqueda).toBeNull();
      expect(r.vuelos).toHaveLength(1);
      expect(tipos(r)).toEqual(['VER_TODOS', 'VOLVER_AL_MENU']);
    });

    it.each([['omitir'], ['sin fecha'], ['Cualquier fecha'], ['¡No importa!']])(
      'FECHA con «%s» busca los próximos vuelos',
      async (frase) => {
        await texto(frase, enFecha);
        expect(buscar).toHaveBeenCalledTimes(1);
        const consulta = buscar.mock.calls[0][0] as Record<string, unknown>;
        expect(consulta.fechaDesde).toBeUndefined();
        expect(consulta.fechaHasta).toBe('2027-11-29');
      },
    );

    it('«Omitir fecha» busca los próximos vuelos hasta el horizonte', async () => {
      const r = await responder({ omitirFecha: true, busqueda: enFecha });
      const consulta = buscar.mock.calls[0][0] as Record<string, unknown>;
      expect(consulta).toEqual({
        origen: ID.pereira,
        destino: ID.bogota,
        fechaDesde: undefined,
        fechaHasta: '2027-11-29',
        pasajeros: 1,
        orden: OrdenBusqueda.SALIDA,
        pagina: 1,
        tamano: 5,
      });
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Bogotá:',
      ]);
    });

    it.each([
      ['31/02/2027', 'No entendí la fecha'],
      ['28/11/2026', 'Esa fecha ya pasó'],
      ['30/11/2027', 'La fecha debe estar entre hoy y dentro de 365 días.'],
    ])(
      'FECHA con «%s» responde el error y repite el paso',
      async (frase, inicio) => {
        const r = await texto(frase, enFecha);
        expect(plano(r.bloques)[0]).toContain(inicio);
        expect(r.busqueda).toEqual({
          paso: 'FECHA',
          origen: por(ID.pereira),
          destino: por(ID.bogota),
        });
        expect(tipos(r)).toEqual(['OMITIR_FECHA']);
        expect(buscar).not.toHaveBeenCalled();
      },
    );

    it('FECHA con un texto que no es fecha ni tema dice que no la entendió', async () => {
      const r = await texto('pronto', enFecha);
      expect(plano(r.bloques)[0]).toContain('No entendí la fecha');
      expect(r.busqueda?.paso).toBe('FECHA');
      expect(tipos(r)).toEqual(['OMITIR_FECHA']);
    });

    it('un tema abandona la búsqueda en cualquier paso', async () => {
      for (const busqueda of [enOrigen, enDestino, enFecha]) {
        const r = await texto('promociones', busqueda);
        expect(r.tema).toBe('PROMOCIONES');
        expect(r.busqueda).toBeNull();
      }
    });

    it('una exclusión abandona la búsqueda y da la excepción', async () => {
      for (const busqueda of [enOrigen, enDestino, enFecha]) {
        const r = await texto('quiero cambiar mi silla', busqueda);
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
        expect(r.busqueda).toBeNull();
      }
    });

    it('en un paso, un texto que es ciudad y tema a la vez se toma como ciudad', async () => {
      // «Cali» no es tema; «Madrid» tampoco: el nombre exacto de ciudad manda sobre los temas.
      const r = await texto('Madrid', enOrigen);
      expect(r.busqueda?.paso).toBe('DESTINO');
    });
  });

  describe('atajo (8.1)', () => {
    it('busca de inmediato, fuera de la búsqueda', async () => {
      const r = await texto('vuelos de Pereira a Madrid');
      expect(buscar).toHaveBeenCalledTimes(1);
      expect(buscar.mock.calls[0][0]).toMatchObject({
        origen: ID.pereira,
        destino: ID.madrid,
        fechaDesde: undefined,
        fechaHasta: '2027-11-29',
      });
      expect(r.vuelos).toHaveLength(1);
    });

    it.each([[enOrigen], [enDestino], [enFecha]])(
      'busca también dentro de la búsqueda (%j)',
      async (busqueda) => {
        const r = await texto('de San José del Guaviare a Bogotá', busqueda);
        expect(buscar.mock.calls[0][0]).toMatchObject({
          origen: ID.guaviare,
          destino: ID.bogota,
        });
        expect(r.busqueda).toBeNull();
      },
    );

    it('con fecha busca ese día', async () => {
      await texto('vuelos de Cali a Madrid el 12/12/2026');
      expect(buscar.mock.calls[0][0]).toMatchObject({
        fechaDesde: '2026-12-12',
        fechaHasta: '2026-12-12',
      });
    });

    it('con una fecha inválida deja el paso en FECHA con las dos ciudades', async () => {
      const r = await texto('vuelos de Pereira a Madrid el 31/02/2027');
      expect(buscar).not.toHaveBeenCalled();
      expect(plano(r.bloques)[0]).toContain('No entendí la fecha');
      expect(r.busqueda).toEqual({
        paso: 'FECHA',
        origen: por(ID.pereira),
        destino: por(ID.madrid),
      });
      expect(tipos(r)).toEqual(['OMITIR_FECHA']);
    });

    it('con el mismo origen y destino pide otro destino', async () => {
      const r = await texto('de Cali a Cali');
      expect(buscar).not.toHaveBeenCalled();
      expect(plano(r.bloques)).toEqual([
        'El destino debe ser distinto del origen.',
      ]);
      expect(r.busqueda).toEqual({ paso: 'DESTINO', origen: por(ID.cali) });
    });

    it('«de Pereira a Narnia»: Narnia no es ciudad y se ignora, busca desde Pereira', async () => {
      const r = await texto('de Pereira a Narnia');
      expect(buscar.mock.calls[0][0]).toMatchObject({
        origen: ID.pereira,
        destino: undefined,
      });
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos desde Pereira:',
      ]);
    });

    it('«quiero vuelos a Narnia» no trae ningún dato: sigue a los temas', async () => {
      const r = await texto('quiero vuelos a Narnia');
      expect(buscar).not.toHaveBeenCalled();
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
    });
  });

  describe('búsqueda en texto libre', () => {
    const ultimaConsulta = () => buscar.mock.calls.at(-1)![0];

    it('busca solo por destino, con «Ver todos»', async () => {
      const r = await texto('quiero vuelos a Madrid');
      expect(ultimaConsulta()).toMatchObject({
        destino: ID.madrid,
        fechaHasta: '2027-11-29',
        orden: OrdenBusqueda.SALIDA,
        pasajeros: 1,
        pagina: 1,
        tamano: 5,
      });
      expect(ultimaConsulta().origen).toBeUndefined();
      expect(plano(r.bloques)).toEqual(['Encontré estos vuelos a Madrid:']);
      expect(r.acciones).toEqual([
        { tipo: 'VER_TODOS', criterios: { destino: ID.madrid } },
        { tipo: 'VOLVER_AL_MENU' },
      ]);
    });

    it('lee ruta, fecha, hora, precio y clase de una misma frase', async () => {
      const r = await texto(
        'vuelos de Pereira a Madrid el viernes en la tarde por menos de 1.500.000 en primera',
      );
      expect(ultimaConsulta()).toMatchObject({
        origen: ID.pereira,
        destino: ID.madrid,
        fechaDesde: '2026-12-04',
        fechaHasta: '2026-12-04',
        horaDesde: '12:00',
        horaHasta: '18:59',
        precioMaximo: 1_500_000,
        clase: 'PRIMERA',
      });
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Madrid el 04/12/2026:',
        'Con: salida de 12:00 a 18:59 · hasta $1.500.000 · Primera.',
      ]);
      expect(r.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: {
          origen: ID.pereira,
          destino: ID.madrid,
          fechaDesde: '2026-12-04',
          fechaHasta: '2026-12-04',
          horaDesde: '12:00',
          horaHasta: '18:59',
          precioMaximo: 1_500_000,
          clase: 'PRIMERA',
        },
      });
    });

    it('un rango de fechas se describe con «del … al …»', async () => {
      const r = await texto('vuelos a Cali del 12 al 15 de diciembre');
      expect(ultimaConsulta()).toMatchObject({
        fechaDesde: '2026-12-12',
        fechaHasta: '2026-12-15',
      });
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos a Cali del 12/12/2026 al 15/12/2026:',
      ]);
    });

    it('«barato» ordena por precio y lo dice', async () => {
      const r = await texto('vuelos baratos a Cali');
      expect(ultimaConsulta().orden).toBe(OrdenBusqueda.PRECIO_ASC);
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos a Cali:',
        'Con: primero los más baratos.',
      ]);
      expect(r.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: { destino: ID.cali, orden: 'PRECIO_ASC' },
      });
    });

    it('tipo, duración y código llegan a la búsqueda', async () => {
      await texto('vuelo 1239');
      expect(ultimaConsulta()).toMatchObject({ codigo: 1239 });
      await texto('vuelos nacionales máximo 3 horas desde Cali');
      expect(ultimaConsulta()).toMatchObject({
        origen: ID.cali,
        tipo: 'NACIONAL',
        duracionMaxima: 3,
      });
    });

    it('lo que no entiende se ignora y busca con el resto', async () => {
      await texto('vuelos a Madrid con wifi');
      expect(ultimaConsulta().destino).toBe(ID.madrid);
    });

    it('sin datos válidos no busca y sigue a los temas', async () => {
      const r = await texto('¿cómo compro tiquetes?');
      expect(buscar).not.toHaveBeenCalled();
      expect(r.tema).not.toBe('BUSQUEDA');
      expect(r.tema).not.toBe('FUERA_DE_ALCANCE');
    });

    it('«busco» abre la búsqueda guiada', async () => {
      const r = await texto('busco');
      expect(r.tema).toBe('BUSCAR_VUELOS');
      expect(r.busqueda).toEqual({ paso: 'ORIGEN' });
    });

    it('«ida y vuelta» con ruta busca la ida y avisa', async () => {
      const r = await texto('ida y vuelta de Pereira a Madrid');
      expect(buscar).toHaveBeenCalledTimes(1);
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos de Pereira a Madrid:',
        'Te muestro los vuelos de ida; el regreso lo eliges en Buscar vuelos.',
      ]);
    });

    it('«ida y vuelta» sin ruta responde su tema', async () => {
      const r = await texto('ida y vuelta');
      expect(buscar).not.toHaveBeenCalled();
      expect(r.tema).toBe('IDA_Y_VUELTA');
    });

    it('sin resultados lo dice con los filtros y sin «Ver todos»', async () => {
      buscar.mockResolvedValue(pagina([]));
      const r = await texto('vuelos de Pereira a Madrid después de las 6');
      expect(plano(r.bloques)).toEqual([
        'No encontré vuelos de Pereira a Madrid con esos filtros por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.',
      ]);
      expect(tipos(r)).toEqual(['BUSCAR_DE_NUEVO', 'VOLVER_AL_MENU']);
    });

    it('si la búsqueda pública rechaza la consulta, responde sin resultados', async () => {
      buscar.mockRejectedValue(
        new ErrorApi(400, CODIGOS_ERROR.VALIDACION, 'No válida.'),
      );
      const r = await texto('vuelos a Madrid');
      expect(r.vuelos).toEqual([]);
      expect(tipos(r)).toEqual(['BUSCAR_DE_NUEVO', 'VOLVER_AL_MENU']);
    });

    it('un error que no es 400 se propaga', async () => {
      buscar.mockRejectedValue(new Error('base caída'));
      await expect(texto('vuelos a Madrid')).rejects.toThrow('base caída');
    });

    it('«Desde $…» sigue siendo económica si tiene cupo, aunque pida primera', async () => {
      buscar.mockResolvedValue(
        pagina([vuelo(1, { precioEconomica: 90000, precioPrimera: 150000 })]),
      );
      const r = await texto('vuelos a Bogotá en primera');
      expect(r.vuelos[0].precioDesde).toBe(90000);
    });

    it('el mismo origen y destino da el mensaje de siempre', async () => {
      const r = await texto('Pereira - Pereira');
      expect(buscar).not.toHaveBeenCalled();
      expect(plano(r.bloques)).toEqual([
        'El destino debe ser distinto del origen.',
      ]);
    });

    describe('fecha que no sirve', () => {
      it('con origen y destino pasa al paso FECHA con el mensaje', async () => {
        const r = await texto('vuelos de Pereira a Madrid el 1/11/2026');
        expect(buscar).not.toHaveBeenCalled();
        expect(plano(r.bloques)).toEqual([
          'Esa fecha ya pasó. Escribe otra o elige «Omitir fecha».',
        ]);
        expect(r.busqueda).toEqual({
          paso: 'FECHA',
          origen: por(ID.pereira),
          destino: por(ID.madrid),
        });
        expect(tipos(r)).toEqual(['OMITIR_FECHA']);
      });

      it('fuera del horizonte', async () => {
        const r = await texto('de Cali a Madrid el 30/11/2027');
        expect(plano(r.bloques)[0]).toContain('dentro de 365 días');
        expect(r.busqueda?.paso).toBe('FECHA');
      });

      it('sin las dos ciudades solo da el mensaje y «Volver al menú»', async () => {
        const r = await texto(
          'vuelos a Madrid el 1/11/2026 por menos de 500 mil',
        );
        expect(buscar).not.toHaveBeenCalled();
        expect(plano(r.bloques)[0]).toContain('Esa fecha ya pasó');
        expect(r.busqueda).toBeNull();
        expect(tipos(r)).toEqual(['VOLVER_AL_MENU']);
      });
    });

    describe('prioridad', () => {
      it.each([
        'vuelos de Pereira a Madrid y mi silla',
        'vuelos a Madrid para mi reserva',
        'pasabordo del vuelo a Madrid',
      ])('«%s» no busca: da la excepción', async (frase) => {
        const r = await texto(frase);
        expect(buscar).not.toHaveBeenCalled();
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
      });
    });

    describe('durante la búsqueda guiada', () => {
      it.each([[enOrigen], [enDestino], [enFecha]])(
        'una frase con intención y datos busca y la abandona (%j)',
        async (busqueda) => {
          const r = await texto('quiero vuelos a Cali mañana', busqueda);
          expect(ultimaConsulta()).toMatchObject({
            destino: ID.cali,
            fechaDesde: '2026-11-30',
          });
          expect(r.busqueda).toBeNull();
        },
      );

      it('en FECHA, la fecha y los filtros se buscan con el origen y el destino del paso', async () => {
        const r = await texto('el viernes en la tarde', enFecha);
        expect(ultimaConsulta()).toMatchObject({
          origen: ID.pereira,
          destino: ID.bogota,
          fechaDesde: '2026-12-04',
          horaDesde: '12:00',
          horaHasta: '18:59',
        });
        expect(plano(r.bloques)).toEqual([
          'Encontré estos vuelos de Pereira a Bogotá el 04/12/2026:',
          'Con: salida de 12:00 a 18:59.',
        ]);
        expect(r.busqueda).toBeNull();
      });

      it('en FECHA, un rango de fechas', async () => {
        await texto('del 12 al 15 de diciembre', enFecha);
        expect(ultimaConsulta()).toMatchObject({
          origen: ID.pereira,
          destino: ID.bogota,
          fechaDesde: '2026-12-12',
          fechaHasta: '2026-12-15',
        });
      });

      it('en FECHA, una ruta propia gana sobre la del paso', async () => {
        await texto('de Cali a Madrid mañana', enFecha);
        expect(ultimaConsulta()).toMatchObject({
          origen: ID.cali,
          destino: ID.madrid,
        });
      });

      it('en FECHA, un texto sin fecha sigue como antes', async () => {
        const r = await texto('por menos de 500 mil', enFecha);
        expect(buscar).not.toHaveBeenCalled();
        expect(plano(r.bloques)[0]).toContain('No entendí la fecha');
      });

      it('en ORIGEN, «Madrid» solo responde el paso', async () => {
        const r = await texto('Madrid', enOrigen);
        expect(buscar).not.toHaveBeenCalled();
        expect(r.busqueda?.paso).toBe('DESTINO');
      });

      it('«Ver todos» también va con la búsqueda guiada', async () => {
        const r = await texto('12/12/2026', enFecha);
        expect(r.acciones[0]).toEqual({
          tipo: 'VER_TODOS',
          criterios: {
            origen: ID.pereira,
            destino: ID.bogota,
            fechaDesde: '2026-12-12',
            fechaHasta: '2026-12-12',
          },
        });
        const omitida = await responder({
          omitirFecha: true,
          busqueda: enFecha,
        });
        expect(omitida.acciones[0]).toEqual({
          tipo: 'VER_TODOS',
          criterios: { origen: ID.pereira, destino: ID.bogota },
        });
      });
    });

    it('nunca lleva usuario, ni con filtros', async () => {
      await texto('vuelos a Madrid hasta $500.000 en la tarde');
      expect(buscar.mock.calls[0]).toHaveLength(3);
      expect(buscar.mock.calls[0][1]).toBeUndefined();
    });
  });

  describe('«Cualquier ciudad»', () => {
    const CUALQUIER = { id: 'CUALQUIERA', nombre: 'Cualquier ciudad' };
    const cualquierOrigen = {
      paso: 'DESTINO',
      origen: 'CUALQUIERA',
    } as const;
    const origenYCualquierDestino = {
      paso: 'FECHA',
      origen: ID.pereira,
      destino: 'CUALQUIERA',
    } as const;
    const cualquierOrigenYDestino = {
      paso: 'FECHA',
      origen: 'CUALQUIERA',
      destino: 'CUALQUIERA',
    } as const;
    const ultimaConsulta = () => buscar.mock.calls.at(-1)![0];

    it.each([
      ['Cualquier ciudad'],
      ['cualquiera'],
      ['CUALQUIER ORIGEN'],
      ['cualquier destino'],
    ])(
      'en ORIGEN, «%s» responde el paso y pregunta el destino',
      async (frase) => {
        const r = await texto(frase, enOrigen);
        expect(plano(r.bloques)).toEqual(['¿A qué ciudad vas?']);
        expect(r.busqueda).toEqual({ paso: 'DESTINO', origen: CUALQUIER });
        expect(buscar).not.toHaveBeenCalled();
      },
    );

    it('en DESTINO, con origen concreto, pasa a FECHA con «Omitir fecha»', async () => {
      const r = await texto('Cualquier ciudad', enDestino);
      expect(r.busqueda).toEqual({
        paso: 'FECHA',
        origen: por(ID.pereira),
        destino: CUALQUIER,
      });
      expect(plano(r.bloques)).toEqual([
        '¿Para qué fecha? Es opcional: si no eliges una, te muestro los próximos vuelos.',
      ]);
      expect(tipos(r)).toEqual(['OMITIR_FECHA']);
    });

    it('en DESTINO, con «Cualquier ciudad» de origen, una ciudad concreta pasa a FECHA con «Omitir fecha»', async () => {
      const r = await texto('Madrid', cualquierOrigen);
      expect(r.busqueda).toEqual({
        paso: 'FECHA',
        origen: CUALQUIER,
        destino: por(ID.madrid),
      });
      expect(tipos(r)).toEqual(['OMITIR_FECHA']);
    });

    it('con «Cualquier ciudad» en los dos, la fecha es obligatoria y no hay «Omitir fecha»', async () => {
      const r = await texto('cualquiera', cualquierOrigen);
      expect(plano(r.bloques)).toEqual([
        '¿Para qué fecha? Como no elegiste origen ni destino, necesito una.',
      ]);
      expect(r.busqueda).toEqual({
        paso: 'FECHA',
        origen: CUALQUIER,
        destino: CUALQUIER,
      });
      expect(r.acciones).toEqual([]);
    });

    it.each([['omitir'], ['sin fecha'], ['No importa']])(
      'con los dos «cualquier», «%s» pide la fecha y repite el paso',
      async (frase) => {
        const r = await texto(frase, cualquierOrigenYDestino);
        expect(plano(r.bloques)).toEqual([
          'Necesito una fecha porque no elegiste origen ni destino.',
        ]);
        expect(r.busqueda?.paso).toBe('FECHA');
        expect(r.acciones).toEqual([]);
        expect(buscar).not.toHaveBeenCalled();
      },
    );

    it('con los dos «cualquier», «Omitir fecha» da 400', async () => {
      await expect(
        responder({ omitirFecha: true, busqueda: cualquierOrigenYDestino }),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        errores: [
          {
            campo: 'omitirFecha',
            mensaje: 'Necesito una fecha porque no elegiste origen ni destino.',
          },
        ],
      });
      expect(buscar).not.toHaveBeenCalled();
    });

    it('con los dos «cualquier», una fecha busca sin ciudades', async () => {
      const r = await texto('12/12/2026', cualquierOrigenYDestino);
      expect(ultimaConsulta()).toMatchObject({
        fechaDesde: '2026-12-12',
        fechaHasta: '2026-12-12',
      });
      expect(ultimaConsulta().origen).toBeUndefined();
      expect(ultimaConsulta().destino).toBeUndefined();
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos el 12/12/2026:',
      ]);
      expect(r.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: { fechaDesde: '2026-12-12', fechaHasta: '2026-12-12' },
      });
    });

    it('con una fecha que no sirve y los dos «cualquier», repite el paso sin «Omitir fecha»', async () => {
      const r = await texto('28/11/2026', cualquierOrigenYDestino);
      expect(plano(r.bloques)).toEqual(['Esa fecha ya pasó. Escribe otra.']);
      expect(r.acciones).toEqual([]);
    });

    it('con los dos «cualquier», un texto que no es fecha no menciona «Omitir fecha»', async () => {
      const r = await texto('pronto', cualquierOrigenYDestino);
      expect(plano(r.bloques)).toEqual([
        'No entendí la fecha. Escríbela como 12/12/2026, «hoy» o «mañana».',
      ]);
      expect(r.busqueda?.paso).toBe('FECHA');
      expect(r.acciones).toEqual([]);
    });

    it('con un solo «cualquier», el mensaje sigue invitando a «Omitir fecha»', async () => {
      const r = await texto('pronto', origenYCualquierDestino);
      expect(plano(r.bloques)[0]).toContain('Omitir fecha');
      expect(tipos(r)).toEqual(['OMITIR_FECHA']);
    });

    it('«Omitir fecha» con un solo «cualquier» busca solo por la ciudad elegida', async () => {
      const r = await responder({
        omitirFecha: true,
        busqueda: origenYCualquierDestino,
      });
      expect(ultimaConsulta()).toMatchObject({ origen: ID.pereira });
      expect(ultimaConsulta().destino).toBeUndefined();
      expect(plano(r.bloques)).toEqual([
        'Encontré estos vuelos desde Pereira:',
      ]);
      expect(r.acciones[0]).toEqual({
        tipo: 'VER_TODOS',
        criterios: { origen: ID.pereira },
      });
    });

    it('una fecha con filtros busca por la ciudad elegida', async () => {
      await texto('el viernes en la tarde', {
        paso: 'FECHA',
        origen: 'CUALQUIERA',
        destino: ID.madrid,
      });
      expect(ultimaConsulta()).toMatchObject({
        destino: ID.madrid,
        fechaDesde: '2026-12-04',
        horaDesde: '12:00',
      });
      expect(ultimaConsulta().origen).toBeUndefined();
    });

    it('«Cualquier ciudad» en los dos no cuenta como origen igual a destino', async () => {
      await expect(
        texto('hoy', cualquierOrigenYDestino),
      ).resolves.toBeDefined();
    });

    it('origen y destino concretos e iguales siguen sin valer', async () => {
      const r = await texto('Pereira', enDestino);
      expect(plano(r.bloques)).toEqual([
        'El destino debe ser distinto del origen.',
      ]);
    });

    it('una ciudad que no existe en el contexto sigue siendo 400', async () => {
      await expect(
        texto('hoy', {
          paso: 'FECHA',
          origen: 'CUALQUIERA',
          destino: '99999999-9999-4999-8999-999999999999',
        }),
      ).rejects.toMatchObject({ estadoHttp: 400 });
    });
  });

  describe('resultados', () => {
    it('muestra como mucho 5 vuelos', async () => {
      buscar.mockResolvedValue(
        pagina([1, 2, 3, 4, 5, 6, 7].map((n) => vuelo(n))),
      );
      const r = await texto('de Pereira a Bogotá');
      expect(r.vuelos.map((v) => v.codigo)).toEqual([1, 2, 3, 4, 5]);
    });

    it('«desde» es el precio de económica si tiene cupo', async () => {
      buscar.mockResolvedValue(
        pagina([
          vuelo(1, {
            cuposEconomica: 3,
            precioEconomica: 90000,
            precioPrimera: 150000,
          }),
        ]),
      );
      const r = await texto('de Pereira a Bogotá');
      expect(r.vuelos[0].precioDesde).toBe(90000);
    });

    it('«desde» es el precio de primera si económica no tiene cupo', async () => {
      buscar.mockResolvedValue(
        pagina([
          vuelo(1, {
            cuposEconomica: 0,
            precioEconomica: 90000,
            precioPrimera: 150000,
          }),
        ]),
      );
      const r = await texto('de Pereira a Bogotá');
      expect(r.vuelos[0].precioDesde).toBe(150000);
    });

    it('cada vuelo trae solo lo que el panel pinta', async () => {
      const r = await texto('de Pereira a Bogotá');
      expect(r.vuelos[0]).toEqual({
        codigo: 1,
        tipo: 'NACIONAL',
        origen: 'Pereira',
        destino: 'Bogotá',
        salida: {
          instante: '2026-12-12T15:00:00.000Z',
          fecha: '12/12/2026',
          hora: '10:00',
          ciudad: 'Pereira',
          zona: 'UTC-5',
        },
        precioDesde: 90000,
      });
      expect(r.tema).toBe('BUSQUEDA');
      expect(r.busqueda).toBeNull();
    });

    it('sin vuelos ofrece buscar de nuevo y volver al menú', async () => {
      buscar.mockResolvedValue(pagina([]));
      const r = await texto('de Pereira a Bogotá');
      expect(plano(r.bloques)).toEqual([
        'No encontré vuelos de Pereira a Bogotá por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.',
      ]);
      expect(tipos(r)).toEqual(['BUSCAR_DE_NUEVO', 'VOLVER_AL_MENU']);
      expect(r.vuelos).toEqual([]);
      expect(r.busqueda).toBeNull();
    });

    it('sin vuelos y con fecha lo dice con la fecha', async () => {
      buscar.mockResolvedValue(pagina([]));
      const r = await texto('de Pereira a Bogotá el 12/12/2026');
      expect(plano(r.bloques)[0]).toContain(
        'No encontré vuelos de Pereira a Bogotá el 12/12/2026 por ahora.',
      );
    });
  });

  describe('RV12: la búsqueda del chatbot nunca lleva usuario', () => {
    const caminos: [string, () => Promise<unknown>][] = [
      ['paso FECHA con una fecha', () => texto('12/12/2026', enFecha)],
      ['paso FECHA con «omitir»', () => texto('omitir', enFecha)],
      [
        'botón «Omitir fecha»',
        () => responder({ omitirFecha: true, busqueda: enFecha }),
      ],
      ['atajo', () => texto('vuelos de Pereira a Madrid')],
      ['atajo con fecha', () => texto('de Pereira a Madrid el 12/12/2026')],
      ['atajo dentro de un paso', () => texto('de Cali a Madrid', enOrigen)],
    ];

    it.each(caminos)(
      '%s: buscar recibe undefined como segundo argumento',
      async (_nombre, camino) => {
        await camino();
        expect(buscar).toHaveBeenCalledTimes(1);
        expect(buscar.mock.calls[0]).toHaveLength(3);
        expect(buscar.mock.calls[0][1]).toBeUndefined();
      },
    );

    it('el botón «Buscar vuelos» no busca', async () => {
      await responder({ boton: 'BUSCAR_VUELOS' });
      expect(buscar).not.toHaveBeenCalled();
    });

    it('con un cliente o con un visitante, el segundo argumento es el mismo', async () => {
      await servicio.responder({ texto: 'de Cali a Madrid' }, true, AHORA);
      await servicio.responder({ texto: 'de Cali a Madrid' }, false, AHORA);
      expect(buscar.mock.calls.map((c) => c[1])).toEqual([
        undefined,
        undefined,
      ]);
    });
  });

  describe('contexto inválido (400)', () => {
    async function error(dto: MensajeChatbotDto): Promise<ErrorApi> {
      try {
        await responder(dto);
      } catch (e) {
        return e as ErrorApi;
      }
      throw new Error('Se esperaba un ErrorApi');
    }

    it('una ciudad de origen que no existe', async () => {
      const e = await error({
        texto: 'Cali',
        busqueda: {
          paso: 'DESTINO',
          origen: '99999999-9999-4999-8999-999999999999',
        },
      });
      expect(e.estadoHttp).toBe(400);
      expect(e.codigo).toBe('VALIDACION');
      expect(e.errores).toEqual([
        { campo: 'busqueda.origen', mensaje: 'La ciudad no existe.' },
      ]);
    });

    it('una ciudad de destino que no existe', async () => {
      const e = await error({
        texto: 'Cali',
        busqueda: {
          paso: 'FECHA',
          origen: ID.pereira,
          destino: '99999999-9999-4999-8999-999999999999',
        },
      });
      expect(e.errores?.[0].campo).toBe('busqueda.destino');
    });

    it('origen igual a destino', async () => {
      const e = await error({
        texto: 'hoy',
        busqueda: { paso: 'FECHA', origen: ID.cali, destino: ID.cali },
      });
      expect(e.errores).toEqual([
        {
          campo: 'busqueda.destino',
          mensaje: 'El destino debe ser distinto del origen.',
        },
      ]);
    });

    it('«Omitir fecha» fuera del paso FECHA', async () => {
      for (const busqueda of [undefined, enOrigen, enDestino]) {
        const e = await error({ omitirFecha: true, busqueda });
        expect(e.estadoHttp).toBe(400);
        expect(e.errores?.[0].campo).toBe('omitirFecha');
      }
      expect(buscar).not.toHaveBeenCalled();
    });

    it('no busca nada con un contexto inválido', async () => {
      await error({
        texto: 'hoy',
        busqueda: { paso: 'FECHA', origen: ID.cali, destino: ID.cali },
      });
      expect(buscar).not.toHaveBeenCalled();
    });
  });
});
