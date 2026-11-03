import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PERIODO_TAREA_REALIZADO_MINUTOS } from './constantes-vuelos';
import { TareaRealizadoService } from './tarea-realizado.service';

function crear(query: jest.Mock) {
  return new TareaRealizadoService({ query } as unknown as DataSource);
}

let logError: jest.SpyInstance;

describe('TareaRealizadoService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('B3.4: corre cada PERIODO_TAREA_REALIZADO_MINUTOS, sin el número repetido', () => {
    const query = jest.fn().mockResolvedValue([[], 0]);
    const tarea = crear(query);
    tarea.onApplicationBootstrap();
    jest.advanceTimersByTime(PERIODO_TAREA_REALIZADO_MINUTOS * 60_000 - 1);
    expect(query).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(query).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(PERIODO_TAREA_REALIZADO_MINUTOS * 60_000);
    expect(query).toHaveBeenCalledTimes(2);
    tarea.onModuleDestroy();
  });

  it('al cerrar la aplicación el temporizador queda detenido', () => {
    const query = jest.fn().mockResolvedValue([[], 0]);
    const tarea = crear(query);
    tarea.onApplicationBootstrap();
    tarea.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(PERIODO_TAREA_REALIZADO_MINUTOS * 120_000);
    expect(query).not.toHaveBeenCalled();
  });

  it('la sentencia solo toca los PROGRAMADO con salida pasada y aumenta la versión', async () => {
    const query = jest.fn().mockResolvedValue([[{ codigo_vuelo: 1 }], 1]);
    const cambiados = await crear(query).registrarRealizados();
    expect(cambiados).toBe(1);
    const sql = (query.mock.calls[0] as [string])[0];
    expect(sql).toContain("estado = 'REALIZADO'");
    expect(sql).toContain('version = version + 1');
    expect(sql).toContain("estado = 'PROGRAMADO' AND salida <= now()");
  });

  it('un fallo se registra y no se propaga', async () => {
    const query = jest.fn().mockRejectedValue(new Error('base'));
    await expect(crear(query).registrarRealizados()).resolves.toBe(0);
    expect(logError).toHaveBeenCalled();
  });
});
