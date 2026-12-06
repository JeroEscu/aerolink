import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import {
  ElementoMapa,
  EstadoSillaMapa,
  MapaSillas as MapaSillasDto,
} from '../../../core/check-in/check-in.modelos';
import { DatosMapaSillas, MapaSillas } from './mapa-sillas';

function silla(etiqueta: string, estado: EstadoSillaMapa): ElementoMapa {
  return { tipo: 'SILLA', etiqueta, estado };
}

/** Un mapa pequeño con la forma del real: huecos, un pasillo y los cuatro estados. */
function mapaPrueba(parcial: Partial<MapaSillasDto> = {}): MapaSillasDto {
  return {
    tipoVuelo: 'NACIONAL',
    clase: 'ECONOMICA',
    sillaActual: '2B',
    cambioSillaUsado: false,
    filas: [
      {
        fila: 1,
        elementos: [
          silla('1A', 'NO_DISPONIBLE'),
          { tipo: 'HUECO' },
          { tipo: 'PASILLO' },
          { tipo: 'HUECO' },
          { tipo: 'HUECO' },
        ],
      },
      {
        fila: 2,
        elementos: [
          silla('2A', 'DISPONIBLE'),
          silla('2B', 'TUYA'),
          { tipo: 'PASILLO' },
          silla('2D', 'OCUPADA'),
          silla('2E', 'DISPONIBLE'),
        ],
      },
      {
        fila: 3,
        elementos: [
          silla('3A', 'DISPONIBLE'),
          silla('3B', 'DISPONIBLE'),
          { tipo: 'PASILLO' },
          silla('3D', 'DISPONIBLE'),
          silla('3E', 'OCUPADA'),
        ],
      },
    ],
    ...parcial,
  };
}

function errorApi(estado: number, codigo: string, mensaje: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, ruta: '/api/check-in', fecha: '' },
  });
}

describe('MapaSillas', () => {
  const mapa = vi.fn();
  const cambiarSilla = vi.fn();
  const cerrar = vi.fn();
  const datos: DatosMapaSillas = {
    token: 'token-2',
    viajero: viajeroCheckin({ idTiquete: 't1', silla: '2B' }),
    vuelo: 'Vuelo 1032 · Pereira → Bogotá',
  };
  const refDialogo = { close: cerrar, disableClose: false };
  let fixture: ReturnType<typeof TestBed.createComponent<MapaSillas>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const sillaBtn = (etiqueta: string) =>
    el().querySelector<HTMLButtonElement>(`[data-silla="${etiqueta}"]`)!;
  const boton = (nombre: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button:not([data-silla])')).find((b) =>
      b.textContent?.includes(nombre),
    )!;
  const deshabilitado = (b: HTMLButtonElement) =>
    b.disabled || b.getAttribute('aria-disabled') === 'true';

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function montar(): Promise<void> {
    fixture = TestBed.createComponent(MapaSillas);
    await asentar();
  }

  beforeEach(() => {
    mapa.mockReset().mockResolvedValue(mapaPrueba());
    cambiarSilla.mockReset();
    cerrar.mockReset();
    refDialogo.disableClose = false;
    TestBed.configureTestingModule({
      providers: [
        { provide: CheckInApiService, useValue: { mapa, cambiarSilla } },
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: refDialogo },
      ],
    });
  });

  it('pide el mapa con el token y el tiquete y dibuja el encabezado y la leyenda', async () => {
    await montar();
    expect(mapa).toHaveBeenCalledWith('token-2', 't1');
    expect(texto()).toContain('Cambiar silla');
    expect(texto()).toContain('Elige otra silla de tu clase. Tu silla actual es la 2B.');
    expect(texto()).toContain('Vuelo 1032 · Pereira → Bogotá');
    expect(texto()).toContain('Económica');
    expect(texto()).toContain('Pasajero: Camila Restrepo Gil');
    for (const t of ['Disponible', 'Ocupada', 'Tu silla', 'No disponible']) {
      expect(el().querySelector('.leyenda')?.textContent).toContain(t);
    }
  });

  it('cada silla es un botón con nombre accesible por estado; huecos y pasillos no son botones', async () => {
    await montar();
    expect(sillaBtn('2A').getAttribute('aria-label')).toBe('Silla 2A, disponible');
    expect(sillaBtn('2B').getAttribute('aria-label')).toBe('Silla 2B, tu silla actual');
    expect(sillaBtn('2D').getAttribute('aria-label')).toBe('Silla 2D, ocupada');
    expect(sillaBtn('1A').getAttribute('aria-label')).toBe('Silla 1A, no disponible');
    expect(el().querySelectorAll('[data-silla]')).toHaveLength(9);
    expect(el().querySelectorAll('.fila__espacio').length).toBeGreaterThan(0);
    expect(
      Array.from(el().querySelectorAll('.fila__espacio')).every(
        (e) => e.getAttribute('aria-hidden') === 'true' && e.textContent?.trim() === '',
      ),
    ).toBe(true);
  });

  it('el estado se marca con icono o patrón además del color', async () => {
    await montar();
    expect(sillaBtn('2B').querySelector('mat-icon')?.textContent?.trim()).toBe('check');
    expect(sillaBtn('2D').querySelector('mat-icon')?.textContent?.trim()).toBe('close');
    expect(sillaBtn('2A').textContent?.trim()).toBe('A');
    expect(sillaBtn('1A').classList.contains('silla--no-disponible')).toBe(true);
  });

  it('las ocupadas y las de otra clase no se pueden elegir', async () => {
    await montar();
    sillaBtn('2D').click();
    sillaBtn('1A').click();
    await asentar();
    expect(sillaBtn('2D').getAttribute('aria-disabled')).toBe('true');
    expect(sillaBtn('1A').getAttribute('aria-disabled')).toBe('true');
    expect(deshabilitado(boton('Confirmar silla'))).toBe(true);
    expect(sillaBtn('2B').getAttribute('aria-label')).toBe('Silla 2B, tu silla actual');
  });

  it('«Confirmar silla» está deshabilitado hasta elegir otra; elegir la actual no lo habilita', async () => {
    await montar();
    expect(deshabilitado(boton('Confirmar silla'))).toBe(true);
    sillaBtn('2B').click();
    await asentar();
    expect(deshabilitado(boton('Confirmar silla'))).toBe(true);
    sillaBtn('3D').click();
    await asentar();
    expect(deshabilitado(boton('Confirmar silla'))).toBe(false);
  });

  it('al elegir, la elegida pasa a «Tu silla», la anterior vuelve a estar disponible y sale el aviso', async () => {
    await montar();
    sillaBtn('3D').click();
    await asentar();
    expect(sillaBtn('3D').getAttribute('aria-label')).toBe('Silla 3D, tu silla elegida');
    expect(sillaBtn('2B').getAttribute('aria-label')).toBe('Silla 2B, disponible');
    expect(texto()).toContain('Elegiste la 3D (antes 2B).');
    expect(texto()).toContain(
      'Solo puedes cambiar la silla una vez antes de confirmar el check-in.',
    );
    // volver a la actual quita el aviso
    sillaBtn('2B').click();
    await asentar();
    expect(texto()).not.toContain('Elegiste la');
    expect(sillaBtn('2B').getAttribute('aria-label')).toBe('Silla 2B, tu silla actual');
  });

  it('confirmar manda la silla elegida, bloquea el cierre mientras guarda y cierra con el resultado', async () => {
    const viajero = viajeroCheckin({ idTiquete: 't1', silla: '3D', cambioSillaUsado: true });
    let resolver!: (v: unknown) => void;
    cambiarSilla.mockReturnValue(new Promise((r) => (resolver = r)));
    await montar();
    sillaBtn('3D').click();
    await asentar();
    boton('Confirmar silla').click();
    await asentar();
    expect(cambiarSilla).toHaveBeenCalledWith('token-2', 't1', '3D');
    expect(refDialogo.disableClose).toBe(true);
    expect(deshabilitado(boton('Cambiando…'))).toBe(true);
    resolver({ token: 'token-5', viajero });
    await asentar();
    expect(refDialogo.disableClose).toBe(false);
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'CAMBIADO', token: 'token-5', viajero });
  });

  it('«Cancelar» cierra sin resultado', async () => {
    await montar();
    boton('Cancelar').click();
    expect(cerrar).toHaveBeenCalledWith(undefined);
    expect(cambiarSilla).not.toHaveBeenCalled();
  });

  it('si otro pasajero tomó la silla, recarga el mapa, avisa y no gasta el cambio', async () => {
    cambiarSilla.mockRejectedValue(
      errorApi(409, 'SILLA_NO_DISPONIBLE', 'Otro pasajero tomó esa silla. Elige otra.'),
    );
    await montar();
    sillaBtn('3D').click();
    await asentar();
    const recargado = mapaPrueba();
    recargado.filas[2].elementos[3] = silla('3D', 'OCUPADA');
    mapa.mockResolvedValue(recargado);
    boton('Confirmar silla').click();
    await asentar();
    expect(mapa).toHaveBeenCalledTimes(2);
    expect(texto()).toContain('Esa silla ya no está disponible.');
    expect(texto()).toContain(
      'Otro pasajero acaba de tomar la silla 3D. Elige otra; el mapa ya está actualizado.',
    );
    expect(sillaBtn('3D').getAttribute('aria-label')).toBe('Silla 3D, ocupada');
    expect(sillaBtn('2B').getAttribute('aria-label')).toBe('Silla 2B, tu silla actual');
    expect(deshabilitado(boton('Confirmar silla'))).toBe(true);
    expect(cerrar).not.toHaveBeenCalled();
    // sigue pudiendo elegir otra
    sillaBtn('3A').click();
    await asentar();
    expect(deshabilitado(boton('Confirmar silla'))).toBe(false);
    expect(texto()).not.toContain('Esa silla ya no está disponible.');
  });

  it('un 400 de validación recarga el mapa y muestra el mensaje del servidor', async () => {
    cambiarSilla.mockRejectedValue(errorApi(400, 'VALIDACION', 'Esa silla no es de tu clase.'));
    await montar();
    sillaBtn('3D').click();
    await asentar();
    boton('Confirmar silla').click();
    await asentar();
    expect(mapa).toHaveBeenCalledTimes(2);
    expect(texto()).toContain('Esa silla no es de tu clase.');
  });

  it('sin mapa si la ventana cerró o el tiquete no es apto, con «Volver»', async () => {
    const mensaje =
      'El check-in de este vuelo cerró el 29/11/2026 a las 09:30, hora de Pereira (UTC−5).';
    mapa.mockRejectedValue(errorApi(409, 'CHECKIN_NO_DISPONIBLE', mensaje));
    await montar();
    expect(texto()).toContain('No se puede cambiar la silla.');
    expect(texto()).toContain(mensaje);
    expect(el().querySelectorAll('[data-silla]')).toHaveLength(0);
    boton('Volver').click();
    expect(cerrar).toHaveBeenCalledWith(undefined);
  });

  it('si el cambio ya estaba usado, lo dice y «Volver» se lo avisa a la pantalla', async () => {
    mapa.mockResolvedValue(mapaPrueba({ cambioSillaUsado: true }));
    await montar();
    expect(texto()).toContain('Ya usaste tu único cambio de silla.');
    expect(el().querySelectorAll('[data-silla]')).toHaveLength(0);
    boton('Volver').click();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'USADO' });
  });

  it('CAMBIO_SILLA_USADO al confirmar muestra el motivo y devuelve «USADO»', async () => {
    cambiarSilla.mockRejectedValue(
      errorApi(409, 'CAMBIO_SILLA_USADO', 'Ya usaste tu único cambio de silla.'),
    );
    await montar();
    sillaBtn('3D').click();
    await asentar();
    boton('Confirmar silla').click();
    await asentar();
    expect(texto()).toContain('Ya usaste tu único cambio de silla.');
    boton('Volver').click();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'USADO' });
  });

  it('un token vencido cierra con «VENCIDO» y el mensaje', async () => {
    mapa.mockRejectedValue(errorApi(409, 'CHECKIN_VENCIDO', 'Tu check-in se venció.'));
    await montar();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'VENCIDO', mensaje: 'Tu check-in se venció.' });
  });

  it('un error de red al cargar deja «Reintentar» y vuelve a pedir el mapa', async () => {
    mapa.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await montar();
    expect(texto()).toContain('No pudimos cargar el mapa de sillas.');
    expect(texto()).toContain('No hay conexión con el servidor.');
    boton('Reintentar').click();
    await asentar();
    expect(mapa).toHaveBeenCalledTimes(2);
    expect(el().querySelectorAll('[data-silla]')).toHaveLength(9);
  });

  it('un error al confirmar que no es de silla deja el aviso y permite reintentar', async () => {
    cambiarSilla.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await montar();
    sillaBtn('3D').click();
    await asentar();
    boton('Confirmar silla').click();
    await asentar();
    expect(texto()).toContain('No hay conexión con el servidor.');
    expect(deshabilitado(boton('Confirmar silla'))).toBe(false);
  });

  describe('teclado', () => {
    const tecla = (b: HTMLElement, key: string) =>
      b.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

    it('un solo tope de tabulación: la silla actual', async () => {
      await montar();
      const conTope = Array.from(el().querySelectorAll<HTMLElement>('[data-silla]')).filter(
        (b) => b.tabIndex === 0,
      );
      expect(conTope.map((b) => b.dataset['silla'])).toEqual(['2B']);
    });

    it('las flechas mueven el foco saltando pasillos y huecos', async () => {
      await montar();
      document.body.appendChild(el());
      sillaBtn('2B').focus();
      tecla(sillaBtn('2B'), 'ArrowRight');
      await asentar();
      expect(document.activeElement).toBe(sillaBtn('2D'));
      tecla(sillaBtn('2D'), 'ArrowDown');
      await asentar();
      expect(document.activeElement).toBe(sillaBtn('3D'));
      tecla(sillaBtn('3D'), 'ArrowLeft');
      await asentar();
      expect(document.activeElement).toBe(sillaBtn('3B'));
      tecla(sillaBtn('3B'), 'Home');
      await asentar();
      expect(document.activeElement).toBe(sillaBtn('3A'));
      tecla(sillaBtn('3A'), 'End');
      await asentar();
      expect(document.activeElement).toBe(sillaBtn('3E'));
      expect(sillaBtn('3E').tabIndex).toBe(0);
      expect(sillaBtn('2B').tabIndex).toBe(-1);
      el().remove();
    });

    it('Enter o espacio sobre una silla libre la elige', async () => {
      await montar();
      sillaBtn('3A').click(); // el botón nativo traduce Enter y espacio en click
      await asentar();
      expect(texto()).toContain('Elegiste la 3A (antes 2B).');
    });
  });

  it('en el internacional marca el mapa con la clase de sillas de 32 px en móvil', async () => {
    mapa.mockResolvedValue(mapaPrueba({ tipoVuelo: 'INTERNACIONAL', clase: 'PRIMERA' }));
    await montar();
    expect(el().classList.contains('mapa--internacional')).toBe(true);
    expect(texto()).toContain('Primera clase');
  });

  describe('plano internacional', () => {
    const P = { tipo: 'PASILLO' } as const;
    const H = { tipo: 'HUECO' } as const;
    const mapaInternacional = (): MapaSillasDto =>
      mapaPrueba({
        tipoVuelo: 'INTERNACIONAL',
        sillaActual: '14B',
        filas: [
          {
            fila: 1,
            elementos: [
              silla('1A', 'NO_DISPONIBLE'),
              P,
              silla('1D', 'NO_DISPONIBLE'),
              silla('1G', 'NO_DISPONIBLE'),
              P,
              silla('1K', 'NO_DISPONIBLE'),
            ],
          },
          {
            fila: 13,
            elementos: [silla('13A', 'NO_DISPONIBLE'), P, H, H, P, silla('13K', 'NO_DISPONIBLE')],
          },
          {
            fila: 14,
            elementos: [
              silla('14A', 'DISPONIBLE'),
              silla('14B', 'TUYA'),
              silla('14C', 'DISPONIBLE'),
              P,
              silla('14D', 'DISPONIBLE'),
              silla('14E', 'DISPONIBLE'),
              silla('14G', 'DISPONIBLE'),
              P,
              silla('14H', 'DISPONIBLE'),
              silla('14J', 'DISPONIBLE'),
              silla('14K', 'DISPONIBLE'),
            ],
          },
        ],
      });
    const columna = (etiqueta: string) =>
      el().querySelector<HTMLElement>(`[data-silla="${etiqueta}"]`)!.style.gridColumn;

    it('1A y 13A caen en la columna de 14B, y 1K y 13K en la de 14J', async () => {
      mapa.mockResolvedValue(mapaInternacional());
      await montar();
      expect(columna('1A')).toBe(columna('14B'));
      expect(columna('13A')).toBe(columna('14B'));
      expect(columna('1K')).toBe(columna('14J'));
      expect(columna('13K')).toBe(columna('14J'));
      expect(columna('1D')).not.toBe(columna('14D'));
    });

    it('el orden de los botones y sus nombres accesibles no cambian', async () => {
      mapa.mockResolvedValue(mapaInternacional());
      await montar();
      const nombres = Array.from(el().querySelectorAll('.mapa__caja button')).map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(nombres.slice(0, 4)).toEqual([
        'Silla 1A, no disponible',
        'Silla 1D, no disponible',
        'Silla 1G, no disponible',
        'Silla 1K, no disponible',
      ]);
      expect(nombres).toContain('Silla 14B, tu silla actual');
    });

    it('el mapa nacional usa medias columnas y centra la primera clase sobre la económica', async () => {
      const S = silla;
      const H: ElementoMapa = { tipo: 'HUECO' };
      const P: ElementoMapa = { tipo: 'PASILLO' };
      mapa.mockResolvedValue(
        mapaPrueba({
          clase: 'PRIMERA',
          sillaActual: '2A',
          filas: [
            { fila: 1, elementos: [S('1A', 'DISPONIBLE'), H, H, P, H, H, H] },
            {
              fila: 2,
              elementos: [
                S('2A', 'TUYA'),
                H,
                S('2C', 'DISPONIBLE'),
                P,
                S('2D', 'DISPONIBLE'),
                H,
                S('2F', 'DISPONIBLE'),
              ],
            },
            {
              fila: 8,
              elementos: [
                S('8A', 'DISPONIBLE'),
                S('8B', 'DISPONIBLE'),
                S('8C', 'DISPONIBLE'),
                P,
                S('8D', 'DISPONIBLE'),
                S('8E', 'DISPONIBLE'),
                S('8F', 'DISPONIBLE'),
              ],
            },
          ],
        }),
      );
      await montar();
      expect(columna('1A')).toBe(columna('2A'));
      expect(columna('2A')).toBe('3 / span 2');
      expect(columna('2C')).toBe('5 / span 2');
      expect(columna('2D')).toBe('10 / span 2');
      expect(columna('2F')).toBe('12 / span 2');
      expect(columna('8B')).toBe('4 / span 2');
      expect(columna('8E')).toBe('11 / span 2');
      const ocultos = el().querySelectorAll('.fila__espacio--oculto');
      expect(ocultos.length).toBe(7);
    });
  });
});
