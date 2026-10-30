import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { ErrorApi } from '../common/errores/error-api';
import { DisponibilidadService } from './disponibilidad.service';
import { VuelosPublicoService } from './vuelos-publico.service';

function crear(query: jest.Mock = jest.fn()) {
  return {
    query,
    servicio: new VuelosPublicoService(
      { query } as unknown as DataSource,
      {} as unknown as DisponibilidadService,
      {} as unknown as AlmacenamientoService,
    ),
  };
}

describe('VuelosPublicoService', () => {
  it.each(['abc', '1.5', '-1', '1234567890', '', '10; DROP'])(
    'B6.6: el código %p da 404 sin consultar la base',
    async (codigo) => {
      const { servicio, query } = crear();
      const error = await servicio.ficha(codigo).catch((e: ErrorApi) => e);
      expect((error as ErrorApi).estadoHttp).toBe(404);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('B6.6: un código que no existe da 404', async () => {
    const { servicio } = crear(jest.fn().mockResolvedValue([]));
    const error = await servicio.ficha('9999').catch((e: ErrorApi) => e);
    expect((error as ErrorApi).estadoHttp).toBe(404);
    expect((error as ErrorApi).message).toBe('No encontramos ese vuelo.');
  });

  it('el código viaja como parámetro, no en el SQL', async () => {
    const { servicio, query } = crear(jest.fn().mockResolvedValue([]));
    await servicio.ficha('1005').catch(() => undefined);
    const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain('1005');
    expect(parametros).toEqual([1005]);
  });
});
