import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BuscarReservaDto } from './buscar-reserva.dto';
import { IniciarCheckinDto } from './iniciar-check-in.dto';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

async function errores<T extends object>(
  clase: new () => T,
  datos: unknown,
): Promise<string[]> {
  const r = await validate(plainToInstance(clase, datos), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const campos = (e: (typeof r)[number], prefijo = ''): string[] => [
    ...(Object.keys(e.constraints ?? {}).length
      ? [`${prefijo}${e.property}`]
      : []),
    ...(e.children ?? []).flatMap((h) => campos(h, `${prefijo}${e.property}.`)),
  ];
  return r.flatMap((e) => campos(e));
}

describe('BuscarReservaDto (CK3)', () => {
  it('normaliza el código (mayúsculas, sin espacios de los extremos) y el documento', () => {
    const dto = plainToInstance(BuscarReservaDto, {
      codigoReserva: ' r000123 ',
      documento: ' áb-12 345 ',
    });
    expect(dto.codigoReserva).toBe('R000123');
    expect(dto.documento).toBe('AB12345');
  });

  it('acepta códigos de más de 6 dígitos', async () => {
    expect(
      await errores(BuscarReservaDto, {
        codigoReserva: 'R1234567',
        documento: '1088000001',
      }),
    ).toEqual([]);
  });

  it.each([
    [{}, ['codigoReserva', 'documento']],
    [{ codigoReserva: 'R123', documento: '1088000001' }, ['codigoReserva']],
    [{ codigoReserva: 'X000123', documento: '1088000001' }, ['codigoReserva']],
    [{ codigoReserva: 'R000123', documento: '1234' }, ['documento']],
    [{ codigoReserva: 'R000123', documento: 'a'.repeat(21) }, ['documento']],
    [{ codigoReserva: 'R000123', documento: '  ' }, ['documento']],
    [{ codigoReserva: 'R000123', documento: 12345678 }, ['documento']],
    [{ codigoReserva: 'R000123', documento: '1088000001', x: 1 }, ['x']],
  ])('rechaza %j', async (datos, campos) => {
    expect(await errores(BuscarReservaDto, datos)).toEqual(campos);
  });
});

describe('IniciarCheckinDto (CK6, CK13)', () => {
  const bloque = (cambios: Record<string, unknown> = {}) => ({
    idTiquete: UUID_A,
    documento: '1088000001',
    correo: 'ana@correo.co',
    ...cambios,
  });

  it('acepta de 1 a 5 bloques distintos', async () => {
    expect(await errores(IniciarCheckinDto, { bloques: [bloque()] })).toEqual(
      [],
    );
    const cinco = Array.from({ length: 5 }, (_, i) =>
      bloque({ idTiquete: `11111111-1111-4111-8111-11111111111${i}` }),
    );
    expect(await errores(IniciarCheckinDto, { bloques: cinco })).toEqual([]);
  });

  it.each([
    ['sin bloques', {}],
    ['lista vacía', { bloques: [] }],
    ['más de 5', { bloques: Array.from({ length: 6 }, () => bloque()) }],
    ['repetidos', { bloques: [bloque(), bloque()] }],
    ['no es lista', { bloques: 'x' }],
  ])('rechaza %s', async (_n, datos) => {
    expect((await errores(IniciarCheckinDto, datos)).length).toBeGreaterThan(0);
  });

  it.each([
    ['documento vacío', { documento: '' }, 'bloques.0.documento'],
    ['documento corto', { documento: '12' }, 'bloques.0.documento'],
    ['correo sin formato', { correo: 'ana' }, 'bloques.0.correo'],
    [
      'correo de más de 254 caracteres',
      { correo: `${'a'.repeat(250)}@correo.co` },
      'bloques.0.correo',
    ],
    ['id que no es UUID', { idTiquete: 'x' }, 'bloques.0.idTiquete'],
    ['campo de más', { otro: 1 }, 'bloques.0.otro'],
  ])('rechaza el bloque con %s', async (_n, cambios, campo) => {
    expect(
      await errores(IniciarCheckinDto, { bloques: [bloque(cambios)] }),
    ).toContain(campo);
  });

  it('normaliza el documento y recorta el correo', () => {
    const dto = plainToInstance(IniciarCheckinDto, {
      bloques: [
        bloque({ documento: ' áb 123-45 ', correo: ' ana@correo.co ' }),
        bloque({ idTiquete: UUID_B }),
      ],
    });
    expect(dto.bloques[0].documento).toBe('AB12345');
    expect(dto.bloques[0].correo).toBe('ana@correo.co');
  });
});
