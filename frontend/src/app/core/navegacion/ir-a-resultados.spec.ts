import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARGA_MINIMA_BUSQUEDA_MS, esperarMinimo, irAResultados } from './ir-a-resultados';

describe('esperarMinimo', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('con una promesa rápida, resuelve recién a los 500 ms', async () => {
    let listo = false;
    void esperarMinimo(Promise.resolve('ok')).then(() => (listo = true));
    await vi.advanceTimersByTimeAsync(CARGA_MINIMA_BUSQUEDA_MS - 1);
    expect(listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(listo).toBe(true);
  });

  it('con una promesa lenta, resuelve al terminar ella, con su valor', async () => {
    let terminar!: (v: string) => void;
    const lenta = new Promise<string>((r) => (terminar = r));
    let valor: string | null = null;
    void esperarMinimo(lenta).then((v) => (valor = v));
    await vi.advanceTimersByTimeAsync(2000);
    expect(valor).toBeNull();
    terminar('tarde');
    await vi.advanceTimersByTimeAsync(0);
    expect(valor).toBe('tarde');
  });

  it('si la promesa falla, el error llega después del mínimo', async () => {
    let motivo: unknown = null;
    void esperarMinimo(Promise.reject(new Error('falla'))).catch((e) => (motivo = e));
    await vi.advanceTimersByTimeAsync(CARGA_MINIMA_BUSQUEDA_MS - 1);
    expect(motivo).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(motivo).toBeInstanceOf(Error);
  });
});

describe('irAResultados', () => {
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
  });

  function preparar(reducir: boolean) {
    window.matchMedia = vi.fn().mockReturnValue({ matches: reducir }) as never;
    const destino = document.createElement('div');
    const foco = document.createElement('h2');
    destino.scrollIntoView = vi.fn();
    foco.focus = vi.fn();
    return { destino, foco };
  }

  it('se desplaza con suavidad y enfoca sin desplazar', () => {
    const { destino, foco } = preparar(false);
    irAResultados(destino, foco);
    expect(destino.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(foco.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('con «reducir movimiento» se desplaza sin animación', () => {
    const { destino, foco } = preparar(true);
    irAResultados(destino, foco);
    expect(destino.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });
});
