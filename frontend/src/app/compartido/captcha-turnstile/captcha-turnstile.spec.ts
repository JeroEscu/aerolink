import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { CaptchaTurnstile, MENSAJE_ERROR_CAPTCHA } from './captcha-turnstile';
import { URL_SCRIPT_TURNSTILE } from './cargador-turnstile';
import { ApiTurnstile, OpcionesTurnstile } from './turnstile';

function scriptsDeTurnstile(): HTMLScriptElement[] {
  return Array.from(document.head.querySelectorAll<HTMLScriptElement>('script')).filter(
    (s) => s.src === URL_SCRIPT_TURNSTILE,
  );
}

describe('CaptchaTurnstile', () => {
  let opciones: OpcionesTurnstile[];
  let api: ApiTurnstile;

  beforeEach(() => {
    opciones = [];
    api = {
      render: vi.fn((_el: HTMLElement, o: OpcionesTurnstile) => {
        opciones.push(o);
        return `widget-${opciones.length}`;
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
  });

  afterEach(() => {
    delete window.turnstile;
    scriptsDeTurnstile().forEach((s) => s.remove());
  });

  describe('con window.turnstile disponible', () => {
    beforeEach(() => {
      window.turnstile = api;
    });

    it('dibuja el widget con la clave del sitio, en español, y no carga el script', async () => {
      const fixture = TestBed.createComponent(CaptchaTurnstile);
      await fixture.whenStable();
      expect(api.render).toHaveBeenCalledTimes(1);
      expect(opciones[0].sitekey).toBe(environment.turnstileSiteKey);
      expect(opciones[0].language).toBe('es');
      expect(scriptsDeTurnstile().length).toBe(0);
      expect(fixture.componentInstance.token()).toBeNull();
    });

    it('entrega el token al resolver y null al expirar', async () => {
      const fixture = TestBed.createComponent(CaptchaTurnstile);
      await fixture.whenStable();
      opciones[0].callback?.('token-123');
      expect(fixture.componentInstance.token()).toBe('token-123');
      opciones[0]['expired-callback']?.();
      expect(fixture.componentInstance.token()).toBeNull();
    });

    it('reiniciar() borra el token y reinicia el widget', async () => {
      const fixture = TestBed.createComponent(CaptchaTurnstile);
      await fixture.whenStable();
      opciones[0].callback?.('token-123');
      fixture.componentInstance.reiniciar();
      expect(fixture.componentInstance.token()).toBeNull();
      expect(api.reset).toHaveBeenCalledWith('widget-1');
    });

    it('quita el widget al destruirse', async () => {
      const fixture = TestBed.createComponent(CaptchaTurnstile);
      await fixture.whenStable();
      fixture.destroy();
      expect(api.remove).toHaveBeenCalledWith('widget-1');
    });
  });

  describe('sin window.turnstile', () => {
    it('carga el script una sola vez aunque haya varios widgets y luego los dibuja', async () => {
      const a = TestBed.createComponent(CaptchaTurnstile);
      const b = TestBed.createComponent(CaptchaTurnstile);
      a.detectChanges();
      b.detectChanges();
      await Promise.resolve();

      const scripts = scriptsDeTurnstile();
      expect(scripts.length).toBe(1);

      window.turnstile = api;
      scripts[0].onload?.(new Event('load'));
      await a.whenStable();
      await b.whenStable();
      expect(api.render).toHaveBeenCalledTimes(2);
      expect(scriptsDeTurnstile().length).toBe(1);
    });

    it('muestra un error en español si el script no carga', async () => {
      const fixture = TestBed.createComponent(CaptchaTurnstile);
      fixture.detectChanges();
      await Promise.resolve();
      scriptsDeTurnstile()[0].onerror?.(new Event('error'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance.error()).toBe(MENSAJE_ERROR_CAPTCHA);
      expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
        MENSAJE_ERROR_CAPTCHA,
      );
      expect(api.render).not.toHaveBeenCalled();
    });
  });
});
