import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BuscarVuelosDto } from './dto/buscar-vuelos.dto';
import { RegistroBusquedasService } from './registro-busquedas.service';

const ID = '11111111-1111-4111-8111-111111111111';

const dto = (datos: Partial<BuscarVuelosDto>): BuscarVuelosDto =>
  Object.assign(new BuscarVuelosDto(), datos);

function preparar(query: jest.Mock = jest.fn().mockResolvedValue([[{}], 1])) {
  const servicio = new RegistroBusquedasService({
    query,
  } as unknown as DataSource);
  return { servicio, query };
}

describe('RegistroBusquedasService.registrar', () => {
  afterEach(() => jest.restoreAllMocks());

  it('guarda la búsqueda de la página 1 con criterios, con consulta parametrizada', async () => {
    const { servicio, query } = preparar();
    await expect(
      servicio.registrar(ID, dto({ origen: 'abc', pasajeros: 2 })),
    ).resolves.toBe(true);
    const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('$2::jsonb');
    expect(sql).not.toContain('abc');
    expect(parametros).toEqual([
      ID,
      JSON.stringify({ origen: 'abc', pasajeros: 2 }),
    ]);
  });

  it('la página 2 no guarda ni consulta', async () => {
    const { servicio, query } = preparar();
    await expect(
      servicio.registrar(ID, dto({ origen: 'abc', pagina: 2 })),
    ).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    ['sin criterios', {}],
    ['solo pasajeros = 1', { pasajeros: 1 }],
    ['solo orden', { orden: 'PRECIO_ASC' as never }],
  ])('%s no guarda', async (_n, datos) => {
    const { servicio, query } = preparar();
    await expect(servicio.registrar(ID, dto(datos))).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it('si es igual a la última del cliente, la consulta no inserta y devuelve false', async () => {
    const { servicio, query } = preparar(jest.fn().mockResolvedValue([[], 0]));
    await expect(servicio.registrar(ID, dto({ origen: 'abc' }))).resolves.toBe(
      false,
    );
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain('WHERE NOT EXISTS');
    expect(sql).toContain('ORDER BY fecha_hora DESC');
    expect(sql).toContain('ultima.criterios = $2::jsonb');
  });

  it('un fallo no se propaga y se registra sin datos personales', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { servicio } = preparar(
      jest.fn().mockRejectedValue(new Error(`falló para ${ID} con abc`)),
    );
    await expect(servicio.registrar(ID, dto({ origen: 'abc' }))).resolves.toBe(
      false,
    );
    expect(error).toHaveBeenCalledTimes(1);
    const mensaje = String((error.mock.calls[0] as unknown[])[0]);
    expect(mensaje).not.toContain(ID);
    expect(mensaje).not.toContain('abc');
  });
});
