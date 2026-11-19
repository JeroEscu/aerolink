import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PERIODO_TAREA_VENCIMIENTO_MINUTOS } from './constantes-reservas';
import { TareaVencimientoService } from './tarea-vencimiento.service';

function crear(query: jest.Mock) {
  return new TareaVencimientoService({ query } as unknown as DataSource);
}

let logError: jest.SpyInstance;

describe('TareaVencimientoService (CU-19)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('R4.5: corre cada 5 minutos, sin el número repetido', () => {
    expect(PERIODO_TAREA_VENCIMIENTO_MINUTOS).toBe(5);
    const query = jest.fn().mockResolvedValue([[], 0]);
    const tarea = crear(query);
    tarea.onApplicationBootstrap();
    jest.advanceTimersByTime(5 * 60_000 - 1);
    expect(query).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(query).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(5 * 60_000);
    expect(query).toHaveBeenCalledTimes(2);
    tarea.onModuleDestroy();
  });

  it('al cerrar la aplicación el temporizador queda detenido', () => {
    const query = jest.fn().mockResolvedValue([[], 0]);
    const tarea = crear(query);
    tarea.onApplicationBootstrap();
    tarea.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(10 * 60_000);
    expect(query).not.toHaveBeenCalled();
  });

  it('la sentencia solo toca las RESERVADA con vencimiento pasado y no envía nada', async () => {
    const query = jest.fn().mockResolvedValue([[{ id_reserva: 'a' }], 1]);
    const cambiadas = await crear(query).registrarVencidas();
    expect(cambiadas).toBe(1);
    expect(query).toHaveBeenCalledTimes(1);
    const sql = (query.mock.calls[0] as [string])[0];
    expect(sql).toContain("SET estado = 'VENCIDA'");
    expect(sql).toContain(
      "estado = 'RESERVADA' AND fecha_vencimiento <= now()",
    );
  });

  it('R4.4: un fallo se registra sin datos y no se propaga', async () => {
    const query = jest
      .fn()
      .mockRejectedValue(new Error('conexión con datos sensibles'));
    await expect(crear(query).registrarVencidas()).resolves.toBe(0);
    expect(logError).toHaveBeenCalledTimes(1);
    const mensaje = (logError.mock.calls[0] as [string])[0];
    expect(mensaje).not.toContain('sensibles');
  });
});
