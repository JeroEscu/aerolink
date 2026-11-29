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
        'quiero cancelar mi vuelo de Pereira a Madrid',
        'vuelos de Pereira a Madrid, y mi silla?',
        'cambiar check-in de Cali a Bogotá',
      ]) {
        const r = await texto(frase);
        expect(r.tema).toBe('FUERA_DE_ALCANCE');
        expect(r.vuelos).toEqual([]);
      }
      expect(buscar).not.toHaveBeenCalled();
    });

    it('la excepción del visitante trae sus acciones', async () => {
      const r = await servicio.responder({ texto: 'cancelar' }, false, AHORA);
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
        'Encontré estos vuelos de Pereira a Bogotá el 12/12/2026 (hasta 5):',
      ]);
      expect(r.busqueda).toBeNull();
      expect(r.vuelos).toHaveLength(1);
      expect(tipos(r)).toEqual(['VOLVER_AL_MENU']);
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
        'Encontré estos vuelos de Pereira a Bogotá (hasta 5):',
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
        const r = await texto('quiero cancelar', busqueda);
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

    it('«de Pereira a Narnia» no es atajo: sigue el orden normal', async () => {
      const r = await texto('de Pereira a Narnia');
      expect(buscar).not.toHaveBeenCalled();
      expect(r.tema).toBe('FUERA_DE_ALCANCE');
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
