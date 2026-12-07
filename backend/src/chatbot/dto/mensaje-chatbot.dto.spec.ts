import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import { BOTONES_CHATBOT } from '../dominio/temas';
import {
  MENSAJE_BOTON_NO_VALIDO,
  MENSAJE_FALTA_CIUDAD,
  MENSAJE_OMITIR_FECHA_NO_VALIDO,
  MENSAJE_PASO_NO_VALIDO,
  MENSAJE_TEXTO_LARGO,
  MENSAJE_TEXTO_VACIO,
  MENSAJE_UNO_SOLO,
  MensajeChatbotDto,
} from './mensaje-chatbot.dto';

const ORIGEN = '3f2b1c7e-8a4d-4c1e-9d51-7a6b2e0f4c11';
const DESTINO = '9a1d5b3c-2e7f-4b68-8c04-1d3e5f7a9b20';

/** Como el ValidationPipe de la aplicación: errores aplanados como { campo, mensaje }. */
async function resultado(datos: unknown) {
  const dto = plainToInstance(MensajeChatbotDto, datos);
  const errores: ValidationError[] = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const campos =
    errores.length > 0 ? (fabricaErroresValidacion(errores).errores ?? []) : [];
  return { dto, campos, mensajes: campos.map((c) => c.mensaje) };
}

describe('MensajeChatbotDto (CU-29)', () => {
  describe('botón', () => {
    it.each(BOTONES_CHATBOT.map((b) => [b]))('acepta %s', async (boton) => {
      expect((await resultado({ boton })).campos).toEqual([]);
    });

    it('rechaza un botón desconocido', async () => {
      const r = await resultado({ boton: 'BORRAR_TODO' });
      expect(r.mensajes).toContain(MENSAJE_BOTON_NO_VALIDO);
    });
  });

  describe('texto', () => {
    it.each([
      ['1 carácter', 'a'],
      ['300 caracteres', 'a'.repeat(300)],
      ['300 emojis (puntos de código, no unidades UTF-16)', '😀'.repeat(300)],
      ['saltos de línea', 'Hola\n\nmundo'],
    ])('acepta %s', async (_nombre, texto) => {
      expect((await resultado({ texto })).campos).toEqual([]);
    });

    it.each([
      ['vacío', ''],
      ['solo espacios', '   \n\t '],
    ])('rechaza %s', async (_nombre, texto) => {
      const r = await resultado({ texto });
      expect(r.campos).toEqual([
        { campo: 'texto', mensaje: MENSAJE_TEXTO_VACIO },
      ]);
    });

    it.each([
      ['301 caracteres', 'a'.repeat(301)],
      ['301 emojis', '😀'.repeat(301)],
    ])('rechaza %s', async (_nombre, texto) => {
      const r = await resultado({ texto });
      expect(r.campos).toEqual([
        { campo: 'texto', mensaje: MENSAJE_TEXTO_LARGO },
      ]);
    });

    it('los mensajes son los del plan', () => {
      expect(MENSAJE_TEXTO_VACIO).toBe('Escribe un mensaje antes de enviar.');
      expect(MENSAJE_TEXTO_LARGO).toBe(
        'El mensaje no puede pasar de 300 caracteres.',
      );
    });

    it('recorta los espacios de los extremos antes de contar', async () => {
      const { dto, campos } = await resultado({
        texto: `  ${'a'.repeat(300)}  `,
      });
      expect(campos).toEqual([]);
      expect(dto.texto).toHaveLength(300);
    });

    it('rechaza un texto que no es cadena', async () => {
      expect((await resultado({ texto: 5 })).mensajes).toContain(
        MENSAJE_TEXTO_VACIO,
      );
      expect((await resultado({ texto: null })).mensajes).toContain(
        MENSAJE_TEXTO_VACIO,
      );
    });
  });

  describe('omitirFecha', () => {
    it('acepta true', async () => {
      expect((await resultado({ omitirFecha: true })).campos).toEqual([]);
    });

    it.each([[false], ['true'], [1], [null]])(
      'rechaza %p',
      async (omitirFecha) => {
        const r = await resultado({ omitirFecha });
        expect(r.mensajes).toContain(MENSAJE_OMITIR_FECHA_NO_VALIDO);
      },
    );
  });

  describe('exactamente uno de boton, texto u omitirFecha', () => {
    it('rechaza el cuerpo vacío', async () => {
      const r = await resultado({});
      expect(r.campos).toEqual([{ campo: 'boton', mensaje: MENSAJE_UNO_SOLO }]);
    });

    it.each([
      [{ boton: 'PAGOS', texto: 'hola' }],
      [{ boton: 'PAGOS', omitirFecha: true }],
      [{ texto: 'hola', omitirFecha: true }],
      [{ boton: 'PAGOS', texto: 'hola', omitirFecha: true }],
    ])('rechaza %j', async (cuerpo) => {
      const r = await resultado(cuerpo);
      expect(r.mensajes).toContain(MENSAJE_UNO_SOLO);
    });

    it('con solo el contexto tampoco alcanza', async () => {
      const r = await resultado({ busqueda: { paso: 'ORIGEN' } });
      expect(r.mensajes).toContain(MENSAJE_UNO_SOLO);
    });
  });

  describe('contexto de la búsqueda', () => {
    it.each([
      [{ paso: 'ORIGEN' }],
      [{ paso: 'DESTINO', origen: ORIGEN }],
      [{ paso: 'FECHA', origen: ORIGEN, destino: DESTINO }],
    ])('acepta %j', async (busqueda) => {
      expect((await resultado({ texto: 'Cali', busqueda })).campos).toEqual([]);
    });

    it('acepta busqueda nula o ausente', async () => {
      expect(
        (await resultado({ texto: 'Cali', busqueda: null })).campos,
      ).toEqual([]);
      expect((await resultado({ texto: 'Cali' })).campos).toEqual([]);
    });

    it('rechaza un paso desconocido', async () => {
      const r = await resultado({ texto: 'Cali', busqueda: { paso: 'FIN' } });
      expect(r.campos).toEqual([
        { campo: 'busqueda.paso', mensaje: MENSAJE_PASO_NO_VALIDO },
      ]);
    });

    it('el paso DESTINO exige el origen', async () => {
      const r = await resultado({
        texto: 'Cali',
        busqueda: { paso: 'DESTINO' },
      });
      expect(r.campos).toEqual([
        { campo: 'busqueda.origen', mensaje: MENSAJE_FALTA_CIUDAD },
      ]);
    });

    it('el paso FECHA exige origen y destino', async () => {
      const r = await resultado({ texto: 'Cali', busqueda: { paso: 'FECHA' } });
      expect(r.campos).toEqual([
        { campo: 'busqueda.origen', mensaje: MENSAJE_FALTA_CIUDAD },
        { campo: 'busqueda.destino', mensaje: MENSAJE_FALTA_CIUDAD },
      ]);
      const sinDestino = await resultado({
        texto: 'Cali',
        busqueda: { paso: 'FECHA', origen: ORIGEN },
      });
      expect(sinDestino.campos.map((c) => c.campo)).toEqual([
        'busqueda.destino',
      ]);
    });

    it.each([['no-es-uuid'], [''], [5], ['3f2b1c7e-8a4d-4c1e-9d51']])(
      'rechaza una ciudad que no es UUID (%p)',
      async (origen) => {
        const r = await resultado({
          texto: 'Cali',
          busqueda: { paso: 'DESTINO', origen },
        });
        expect(r.campos).toEqual([
          { campo: 'busqueda.origen', mensaje: 'Elige una ciudad válida.' },
        ]);
      },
    );

    it.each([
      [{ paso: 'DESTINO', origen: 'CUALQUIERA' }],
      [{ paso: 'FECHA', origen: 'CUALQUIERA', destino: DESTINO }],
      [{ paso: 'FECHA', origen: ORIGEN, destino: 'CUALQUIERA' }],
      [{ paso: 'FECHA', origen: 'CUALQUIERA', destino: 'CUALQUIERA' }],
    ])('acepta «CUALQUIERA» como ciudad: %j', async (busqueda) => {
      expect((await resultado({ texto: 'Cali', busqueda })).campos).toEqual([]);
    });

    it.each([['cualquiera'], ['Cualquier ciudad'], ['CUALQUIERA ']])(
      'rechaza otras formas de «CUALQUIERA» (%p)',
      async (destino) => {
        const r = await resultado({
          texto: 'Cali',
          busqueda: { paso: 'FECHA', origen: ORIGEN, destino },
        });
        expect(r.campos).toEqual([
          { campo: 'busqueda.destino', mensaje: 'Elige una ciudad válida.' },
        ]);
      },
    );

    it('rechaza un contexto que no es objeto', async () => {
      const r = await resultado({ texto: 'Cali', busqueda: 'ORIGEN' });
      expect(r.campos.length).toBeGreaterThan(0);
    });

    it('rechaza campos no declarados en el contexto', async () => {
      const r = await resultado({
        texto: 'Cali',
        busqueda: { paso: 'ORIGEN', fecha: '2026-12-12' },
      });
      expect(r.campos).toEqual([
        { campo: 'busqueda.fecha', mensaje: 'Este campo no está permitido.' },
      ]);
    });
  });

  it('rechaza campos no declarados', async () => {
    const r = await resultado({ texto: 'hola', esCliente: true });
    expect(r.campos).toEqual([
      { campo: 'esCliente', mensaje: 'Este campo no está permitido.' },
    ]);
  });
});
