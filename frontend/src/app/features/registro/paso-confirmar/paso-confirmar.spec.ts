import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiTurnstile, OpcionesTurnstile } from '../../../compartido/captcha-turnstile/turnstile';
import { crearGrupoConfirmar, GrupoConfirmar } from '../formularios-registro';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { PasoConfirmar } from './paso-confirmar';

@Component({
  imports: [PasoConfirmar],
  template: `<app-paso-confirmar [grupo]="grupo" (crearCuenta)="tokens.push($event)" />`,
})
class Anfitrion {
  servidor = new ErroresServidor();
  grupo: GrupoConfirmar = crearGrupoConfirmar(this.servidor);
  tokens: string[] = [];
}

function archivo(nombre: string, tipo: string, bytes = 10): File {
  return new File([new Uint8Array(bytes)], nombre, { type: tipo });
}

describe('PasoConfirmar (paso 4)', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let opciones: OpcionesTurnstile[];
  let api: ApiTurnstile;

  const el = () => fixture.nativeElement as HTMLElement;
  const entradaArchivo = () =>
    el().querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
  const grupo = () => fixture.componentInstance.grupo;

  async function elegirArchivo(f: File): Promise<void> {
    Object.defineProperty(entradaArchivo(), 'files', { value: [f], configurable: true });
    entradaArchivo().dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  const boton = (texto: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(texto),
    );

  beforeEach(async () => {
    opciones = [];
    api = {
      render: vi.fn((_c: HTMLElement, o: OpcionesTurnstile) => {
        opciones.push(o);
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    window.turnstile = api;
    URL.createObjectURL = vi.fn(() => 'blob:vista-previa');
    URL.revokeObjectURL = vi.fn();
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
  });

  afterEach(() => {
    delete window.turnstile;
    document.querySelectorAll('mat-dialog-container').forEach((d) => d.remove());
  });

  it('HU-1.8: el aviso de datos no editables y la suscripción desmarcada', () => {
    expect(el().querySelector('app-aviso')?.textContent).toContain(
      'el documento, la fecha de nacimiento, el lugar de nacimiento, el correo y el usuario no se podrán cambiar',
    );
    expect(grupo().controls.suscritoNoticias.value).toBe(false);
    expect(grupo().controls.aceptaTratamientoDatos.value).toBe(false);
  });

  describe('foto de perfil (HU-1.6)', () => {
    it('acepta JPG, PNG o WebP de hasta 2 MB y muestra la vista previa', async () => {
      const f = archivo('foto.png', 'image/png');
      await elegirArchivo(f);
      expect(grupo().controls.imagen.value).toBe(f);
      expect(el().querySelector<HTMLImageElement>('img.foto__imagen')?.alt).toBe(
        'Vista previa de tu foto de perfil',
      );
      expect(boton('Cambiar')).toBeTruthy();
      expect(el().querySelector('.campo__error')).toBeNull();
    });

    it('rechaza un tipo que no es JPG, PNG o WebP y permite elegir otra', async () => {
      await elegirArchivo(archivo('doc.pdf', 'application/pdf'));
      expect(grupo().controls.imagen.value).toBeNull();
      expect(el().querySelector('.campo__error')?.textContent).toContain(
        'La foto debe ser JPG, PNG o WebP.',
      );
      expect(el().querySelector('img.foto__imagen')).toBeNull();

      const buena = archivo('foto.webp', 'image/webp');
      await elegirArchivo(buena);
      expect(grupo().controls.imagen.value).toBe(buena);
      expect(el().querySelector('.campo__error')).toBeNull();
    });

    it('rechaza más de 2 MB', async () => {
      await elegirArchivo(archivo('grande.jpg', 'image/jpeg', 2 * 1024 * 1024 + 1));
      expect(grupo().controls.imagen.value).toBeNull();
      expect(el().querySelector('.campo__error')?.textContent).toContain(
        'La foto no puede pesar más de 2 MB.',
      );
    });

    it('«Quitar» deja continuar sin foto', async () => {
      await elegirArchivo(archivo('foto.png', 'image/png'));
      boton('Quitar')?.click();
      await fixture.whenStable();
      expect(grupo().controls.imagen.value).toBeNull();
      expect(el().querySelector('img.foto__imagen')).toBeNull();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-previa');
      expect(boton('Subir')).toBeTruthy();
    });

    it('tras «Quitar» el foco pasa a «Subir» y se anuncia', async () => {
      await elegirArchivo(archivo('foto.png', 'image/png'));
      boton('Quitar')?.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(boton('Subir'));
      expect(el().querySelector('[role="status"]')?.textContent).toContain('Foto quitada');
    });

    it('«Subir» abre el selector de archivos (clic en el input oculto)', () => {
      const clic = vi.spyOn(entradaArchivo(), 'click').mockImplementation(() => undefined);
      boton('Subir')?.click();
      expect(clic).toHaveBeenCalledTimes(1);
    });

    it('los botones tienen nombre accesible y el campo de archivo no entra en el orden de tabulación', () => {
      expect(boton('Subir')?.getAttribute('aria-label')).toBe('Subir foto de perfil');
      expect(entradaArchivo().hidden).toBe(true);
    });
  });

  describe('HU-1.5: casilla de tratamiento de datos', () => {
    it('sin marcar no emite y muestra que es obligatoria, asociada a la casilla', async () => {
      opciones[0].callback?.('tok');
      boton('Crear cuenta')?.click();
      await fixture.whenStable();
      expect(fixture.componentInstance.tokens).toEqual([]);
      const error = el().querySelector('#acepta-error');
      expect(error?.textContent).toContain('Debes aceptar el tratamiento de tus datos personales');
      expect(
        el()
          .querySelectorAll('mat-checkbox')[1]
          .querySelector('input')
          ?.getAttribute('aria-describedby'),
      ).toBe('acepta-error');
    });

    it('marcada y con CAPTCHA resuelto emite el token del CAPTCHA', async () => {
      el().querySelectorAll('mat-checkbox')[1].querySelector<HTMLInputElement>('input')?.click();
      opciones[0].callback?.('tok-1');
      await fixture.whenStable();
      boton('Crear cuenta')?.click();
      await fixture.whenStable();
      expect(fixture.componentInstance.tokens).toEqual(['tok-1']);
    });

    it('sin CAPTCHA resuelto no emite y lo pide', async () => {
      el().querySelectorAll('mat-checkbox')[1].querySelector<HTMLInputElement>('input')?.click();
      await fixture.whenStable();
      boton('Crear cuenta')?.click();
      await fixture.whenStable();
      expect(fixture.componentInstance.tokens).toEqual([]);
      expect(el().textContent).toContain('Completa la verificación de seguridad');
    });
  });

  describe('HU-1.8: diálogo de tratamiento de datos', () => {
    it('el enlace abre un diálogo con el texto aprobado y «Entendido» lo cierra', async () => {
      const enlace = el().querySelector<HTMLAnchorElement>('a.enlace');
      expect(enlace?.getAttribute('role')).toBe('button');
      expect(enlace?.tabIndex).toBe(0);
      enlace?.click();
      await fixture.whenStable();

      const dialogo = document.querySelector('mat-dialog-container') as HTMLElement;
      expect(dialogo).toBeTruthy();
      expect(dialogo.querySelector('h2')?.textContent).toContain('Tratamiento de datos personales');
      expect(dialogo.textContent).toContain('Ley 1581 de 2012');
      // Abrirlo no marca la casilla.
      expect(grupo().controls.aceptaTratamientoDatos.value).toBe(false);

      (
        Array.from(dialogo.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Entendido'),
        ) as HTMLButtonElement
      ).click();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 300));
      expect(document.querySelector('mat-dialog-container')).toBeNull();
    });
  });
});
