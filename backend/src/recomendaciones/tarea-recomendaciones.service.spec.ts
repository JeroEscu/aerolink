import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { CorreoService } from '../correo/correo.service';
import { PERIODO_TAREA_RECOMENDACIONES_MINUTOS } from './constantes-recomendaciones';
import { RecomendacionesService } from './recomendaciones.service';
import { TareaRecomendacionesService } from './tarea-recomendaciones.service';

function crear(
  query: jest.Mock,
  calcular: jest.Mock = jest.fn().mockResolvedValue({
    calculado: true,
    guardada: true,
  }),
) {
  const enviar = jest.fn();
  const tarea = new TareaRecomendacionesService(
    { query, transaction: jest.fn() } as unknown as DataSource,
    { calcularParaCliente: calcular } as unknown as RecomendacionesService,
    { enviar } as unknown as CorreoService,
    { getOrThrow: () => 'http://localhost:4200' } as unknown as ConfigService,
  );
  return { tarea, calcular, enviar };
}

describe('TareaRecomendacionesService (RC3, RC4)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('corre cada 5 minutos y se detiene al cerrar la aplicación', () => {
    expect(PERIODO_TAREA_RECOMENDACIONES_MINUTOS).toBe(5);
    const query = jest.fn().mockResolvedValue([]);
    const { tarea } = crear(query);
    tarea.onApplicationBootstrap();
    jest.advanceTimersByTime(5 * 60_000 - 1);
    expect(query).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(query).toHaveBeenCalled();
    tarea.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('el temporizador no mantiene vivo el proceso (unref)', () => {
    const { tarea } = crear(jest.fn().mockResolvedValue([]));
    tarea.onApplicationBootstrap();
    const temporizador = (tarea as unknown as { temporizador: NodeJS.Timeout })
      .temporizador;
    expect(temporizador.hasRef()).toBe(false);
    tarea.onModuleDestroy();
  });

  it('si la corrida anterior no terminó, la del temporizador no empieza otra', () => {
    let liberar: (v: unknown[]) => void = () => undefined;
    const query = jest.fn().mockReturnValue(
      new Promise<unknown[]>((resolve) => {
        liberar = resolve;
      }),
    );
    const { tarea } = crear(query);
    tarea.onApplicationBootstrap();
    jest.advanceTimersByTime(5 * 60_000);
    jest.advanceTimersByTime(5 * 60_000);
    expect(query).toHaveBeenCalledTimes(1);
    liberar([]);
    tarea.onModuleDestroy();
  });

  it('con forzar, la consulta de clientes recibe forzar = true y se calcula con forzar', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id_cliente: 'c1' }])
      .mockResolvedValue([]);
    const { tarea, calcular } = crear(query);
    const resumen = await tarea.ejecutar({ forzar: true });
    expect((query.mock.calls[0] as [string, unknown[]])[1][1]).toBe(true);
    expect(calcular).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ forzar: true, vista: false }),
    );
    expect(resumen).toEqual({ calculadas: 1, guardadas: 1, correos: 0 });
  });

  it('sin forzar, el cálculo respeta el periodo y las recomendaciones de la tarea quedan sin ver', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id_cliente: 'c1' }])
      .mockResolvedValue([]);
    const { tarea, calcular } = crear(query);
    await tarea.ejecutar();
    expect((query.mock.calls[0] as [string, unknown[]])[1][1]).toBe(false);
    expect(calcular).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ forzar: false, vista: false }),
    );
  });

  it('calcula a ACTIVOS y BLOQUEADOS; el correo solo a ACTIVOS (P10b, RV16)', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const { tarea } = crear(query);
    await tarea.ejecutar();
    const sqlCalculo = (query.mock.calls[0] as [string])[0];
    const sqlCorreo = (query.mock.calls[1] as [string])[0];
    expect(sqlCalculo).toContain("u.estado IN ('ACTIVO', 'BLOQUEADO')");
    expect(sqlCorreo).toContain("u.estado = 'ACTIVO'");
  });

  it('un fallo con un cliente no detiene a los demás ni se propaga, y no registra datos', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id_cliente: 'c1' }, { id_cliente: 'c2' }])
      .mockResolvedValue([]);
    const calcular = jest
      .fn()
      .mockRejectedValueOnce(new Error('secreto@correo.co'))
      .mockResolvedValue({ calculado: true, guardada: false });
    const { tarea } = crear(query, calcular);
    const resumen = await tarea.ejecutar();
    expect(calcular).toHaveBeenCalledTimes(2);
    expect(resumen.calculadas).toBe(1);
    const mensajes = (Logger.prototype.error as unknown as jest.Mock).mock
      .calls as unknown[][];
    expect(JSON.stringify(mensajes)).not.toContain('secreto');
  });

  it('si la base falla, ejecutar no lanza', async () => {
    const query = jest.fn().mockRejectedValue(new Error('caída'));
    const { tarea } = crear(query);
    await expect(tarea.ejecutar()).resolves.toEqual({
      calculadas: 0,
      guardadas: 0,
      correos: 0,
    });
  });
});
