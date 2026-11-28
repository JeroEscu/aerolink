import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EnviarMensajeDto } from './enviar-mensaje.dto';

async function resultado(datos: unknown) {
  const dto = plainToInstance(EnviarMensajeDto, datos);
  const errores = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return {
    dto,
    mensajes: errores.flatMap((e) => Object.values(e.constraints ?? {})),
  };
}

const VACIO = 'Escribe un mensaje antes de enviar.';
const LARGO = 'El mensaje no puede pasar de 1000 caracteres.';

describe('EnviarMensajeDto (MS4)', () => {
  it.each([
    ['1 carácter', 'a'],
    ['1000 caracteres', 'a'.repeat(1000)],
    ['1000 emojis', '😀'.repeat(1000)],
    ['saltos de línea', 'Hola\n\nmundo'],
  ])('acepta %s', async (_nombre, contenido) => {
    expect((await resultado({ contenido })).mensajes).toEqual([]);
  });

  it.each([
    ['vacío', ''],
    ['solo espacios', '   \n\t '],
  ])('rechaza %s', async (_nombre, contenido) => {
    expect((await resultado({ contenido })).mensajes).toEqual([VACIO]);
  });

  it('rechaza el campo ausente o que no es texto', async () => {
    expect((await resultado({})).mensajes).toEqual([VACIO]);
    expect((await resultado({ contenido: 5 })).mensajes).toEqual([VACIO]);
    expect((await resultado({ contenido: null })).mensajes).toEqual([VACIO]);
  });

  it.each([
    ['1001 caracteres', 'a'.repeat(1001)],
    ['1001 emojis', '😀'.repeat(1001)],
  ])('rechaza %s', async (_nombre, contenido) => {
    expect((await resultado({ contenido })).mensajes).toEqual([LARGO]);
  });

  it('recorta los espacios de los extremos antes de contar', async () => {
    const { dto, mensajes } = await resultado({
      contenido: `  ${'a'.repeat(1000)}  `,
    });
    expect(mensajes).toEqual([]);
    expect(dto.contenido).toHaveLength(1000);
  });

  it('rechaza campos no declarados', async () => {
    const { mensajes } = await resultado({ contenido: 'Hola', estado: 'X' });
    expect(mensajes).toHaveLength(1);
  });
});
