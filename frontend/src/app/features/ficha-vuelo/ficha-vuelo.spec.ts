import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { FichaVuelo as Ficha, HoraVuelo } from '../../core/modelos/vuelo';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { FichaVuelo } from './ficha-vuelo';

const hora = (fecha: string, h: string, ciudad: string, zona = 'UTC-5'): HoraVuelo => ({
  instante: '2026-11-05T11:50:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona,
});

const programado: Ficha = {
  codigo: 1009,
  estado: 'PROGRAMADO',
  tipo: 'INTERNACIONAL',
  origen: 'Bogotá',
  destino: 'Miami',
  salida: hora('05/11/2026', '06:50', 'Bogotá'),
  llegada: hora('05/11/2026', '10:25', 'Miami'),
  duracionMinutos: 215,
  imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
  visible: true,
  agotado: false,
  promocion: null,
  clases: {
    ECONOMICA: { costo: 1290000, precio: 1290000, cupos: 140 },
    PRIMERA: { costo: 3100000, precio: 3100000, cupos: 38 },
  },
};

describe('FichaVuelo', () => {
  let fixture: ComponentFixture<FichaVuelo>;
  const ficha = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function abrir(respuesta: Ficha | HttpErrorResponse) {
    ficha.mockReset();
    if (respuesta instanceof HttpErrorResponse) {
      ficha.mockRejectedValue(respuesta);
    } else {
      ficha.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VuelosApiService, useValue: { ficha } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ codigo: '1009' })) },
        },
      ],
    });
    fixture = TestBed.createComponent(FichaVuelo);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('PROGRAMADO: estado, tipo, ruta, salida y llegada con zona, duración, precios y cupos', async () => {
    await abrir(programado);
    expect(ficha).toHaveBeenCalledWith('1009');
    expect(el().querySelector('h1')?.textContent).toContain('Vuelo 1009');
    expect(texto()).toContain('PROGRAMADO');
    expect(texto()).toContain('Bogotá → Miami');
    expect(texto()).toContain('05/11/2026 · 06:50');
    expect(texto()).toContain('Bogotá, UTC-5');
    expect(texto()).toContain('Miami, UTC-5');
    expect(texto()).toContain('3 h 35 min');
    expect(texto()).toContain('Clases y precios');
    expect(texto()).toContain('140 cupos');
    expect(texto()).toContain('$ 1.290.000');
    expect(texto()).toContain('$ 3.100.000');
    expect(texto()).toContain('Reservar y comprar llegan en la siguiente iteración');
    const regreso = el().querySelector<HTMLAnchorElement>('a.ficha__regreso');
    expect(regreso?.getAttribute('href')).toBe('/vuelos?regreso=1009');
    expect(el().querySelector('button[type="submit"]')).toBeNull();
  });

  it('con promoción muestra por clase el costo base tachado, el porcentaje y el precio final (C2)', async () => {
    await abrir({
      ...programado,
      promocion: 10,
      clases: {
        ECONOMICA: { costo: 1290000, precio: 1161000, cupos: 140 },
        PRIMERA: { costo: 3100000, precio: 2790000, cupos: 38 },
      },
    });
    const filas = Array.from(el().querySelectorAll('tbody tr'));
    expect(filas[0].querySelector('s')?.textContent).toContain('$ 1.290.000');
    expect(filas[0].querySelector('strong')?.textContent).toContain('$ 1.161.000');
    expect(filas[1].querySelector('s')?.textContent).toContain('$ 3.100.000');
    expect(filas[1].querySelector('strong')?.textContent).toContain('$ 2.790.000');
    expect(filas[0].querySelector('.promo')?.textContent).toContain('-10 %');
  });

  it('sin promoción solo muestra el costo base, sin tachado (C2)', async () => {
    await abrir(programado);
    expect(el().querySelector('tbody s')).toBeNull();
    expect(el().querySelector('tbody .promo')).toBeNull();
  });

  it('agotado: aviso y «Agotado» en cada clase, sin acción de compra', async () => {
    await abrir({
      ...programado,
      agotado: true,
      clases: {
        ECONOMICA: { costo: 240000, precio: 240000, cupos: 0 },
        PRIMERA: { costo: 520000, precio: 520000, cupos: 0 },
      },
    });
    expect(texto()).toContain('Este vuelo está agotado: no quedan cupos en ninguna clase.');
    expect(el().querySelectorAll('td .agotado').length).toBe(2);
    expect(el().querySelector('td .agotado mat-icon')).not.toBeNull();
  });

  it('una sola clase en 0 muestra «0 cupos» y la otra conserva sus cupos', async () => {
    await abrir({
      ...programado,
      clases: {
        ECONOMICA: { costo: 1, precio: 1, cupos: 5 },
        PRIMERA: { costo: 2, precio: 2, cupos: 0 },
      },
    });
    expect(el().querySelectorAll('td .agotado').length).toBe(0);
    expect(el().querySelector('.sin-cupos')?.textContent).toBe('0 cupos');
    expect(texto()).toContain('5 cupos');
  });

  it('CANCELADO: aviso de Error, «No disponible» en cupos, ningún precio ni acción', async () => {
    await abrir({ ...programado, estado: 'CANCELADO', clases: null, visible: false });
    expect(texto()).toContain('Este vuelo fue cancelado.');
    expect(el().querySelector('app-aviso.aviso--error')).not.toBeNull();
    expect(texto()).toContain('CANCELADO');
    expect(el().querySelectorAll('td.tenue').length).toBe(2);
    expect(texto()).toContain('Clases');
    expect(texto()).not.toContain('Clases y precios');
    expect(texto()).not.toContain('Precio por pasajero');
    expect(texto()).not.toContain('$');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
  });

  it('REALIZADO: aviso de Información, solo consulta y sin precios', async () => {
    await abrir({ ...programado, estado: 'REALIZADO', clases: null, visible: false });
    expect(texto()).toContain('Este vuelo ya se realizó.');
    expect(el().querySelector('app-aviso.aviso--informacion')).not.toBeNull();
    expect(texto()).toContain('No disponible');
    expect(texto()).not.toContain('$');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
  });

  it('PROGRAMADO dentro del cierre: aviso de Información y sin acción de compra', async () => {
    await abrir({ ...programado, visible: false });
    expect(texto()).toContain('Este vuelo sale muy pronto.');
    expect(texto()).not.toContain('Reservar y comprar llegan');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
  });

  it('código inexistente: «No encontramos ese vuelo» con enlace al inicio', async () => {
    await abrir(new HttpErrorResponse({ status: 404 }));
    expect(el().querySelector('h1')?.textContent).toContain('No encontramos ese vuelo');
    expect(el().querySelector('.vacio a')?.getAttribute('href')).toBe('/');
  });

  it('otro error: muestra el aviso y permite reintentar', async () => {
    await abrir(new HttpErrorResponse({ status: 500 }));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    ficha.mockResolvedValue(programado);
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('h1')?.textContent).toContain('Vuelo 1009');
  });
});
