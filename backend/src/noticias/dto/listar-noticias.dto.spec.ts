import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListarNoticiasDto } from './listar-noticias.dto';

async function mensajes(datos: unknown): Promise<string[]> {
  const r = await validate(plainToInstance(ListarNoticiasDto, datos), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return r.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('ListarNoticiasDto (NT1)', () => {
  it.each(['VUELO', 'PROMOCION', 'CANCELACION'])(
    'acepta tipo %s',
    async (t) => {
      expect(await mensajes({ tipo: t })).toEqual([]);
    },
  );

  it('acepta la consulta sin tipo ni página', async () => {
    expect(await mensajes({})).toEqual([]);
    expect(await mensajes({ pagina: '2' })).toEqual([]);
  });

  it.each(['OTRO', 'vuelo', "VUELO'--", ''])('rechaza tipo «%s»', async (t) => {
    expect(await mensajes({ tipo: t })).toEqual([
      'El tipo de noticia debe ser VUELO, PROMOCION o CANCELACION.',
    ]);
  });

  it('rechaza un tipo repetido (arreglo)', async () => {
    expect(await mensajes({ tipo: ['VUELO', 'PROMOCION'] })).toHaveLength(1);
  });

  it('conserva el error de la página', async () => {
    expect(await mensajes({ pagina: '0' })).toEqual([
      'La página debe ser un número entero de 1 en adelante.',
    ]);
  });
});
