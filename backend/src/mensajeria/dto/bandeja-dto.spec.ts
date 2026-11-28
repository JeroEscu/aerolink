import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListarBandejaDto } from './listar-bandeja.dto';
import { ResponderMensajeDto } from './responder-mensaje.dto';

async function errores(clase: new () => object, datos: unknown) {
  const r = await validate(plainToInstance(clase, datos), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return r.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('ListarBandejaDto', () => {
  it('acepta vacío, estados válidos y página', async () => {
    expect(await errores(ListarBandejaDto, {})).toEqual([]);
    expect(
      await errores(ListarBandejaDto, { estado: 'RESPONDIDO', pagina: '3' }),
    ).toEqual([]);
  });

  it.each(['otro', 'pendiente', ''])('rechaza estado «%s»', async (e) => {
    expect(await errores(ListarBandejaDto, { estado: e })).toEqual([
      'El estado debe ser PENDIENTE o RESPONDIDO.',
    ]);
  });

  it.each(['0', 'x', '1.5'])('rechaza página «%s»', async (p) => {
    expect(await errores(ListarBandejaDto, { pagina: p })).toEqual([
      'La página debe ser un número entero de 1 en adelante.',
    ]);
  });
});

describe('ResponderMensajeDto', () => {
  it('acepta de 1 a 1000 caracteres tras recortar', async () => {
    expect(await errores(ResponderMensajeDto, { contenido: '  ok ' })).toEqual(
      [],
    );
    expect(
      await errores(ResponderMensajeDto, { contenido: '😀'.repeat(1000) }),
    ).toEqual([]);
  });

  it('rechaza vacío, solo espacios y 1001', async () => {
    expect(await errores(ResponderMensajeDto, { contenido: '   ' })).toEqual([
      'Escribe un mensaje antes de enviar.',
    ]);
    expect(
      await errores(ResponderMensajeDto, { contenido: '😀'.repeat(1001) }),
    ).toEqual(['El mensaje no puede pasar de 1000 caracteres.']);
  });
});
