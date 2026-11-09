import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import {
  PromocionCreada,
  PromocionDeVuelo,
  PromocionesVuelo,
} from '../../../core/modelos/promocion';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';
import { PaginaPromociones, textoEfecto } from './promociones-vuelo';

const promo = (
  id: string,
  porcentaje: number,
  efecto: PromocionDeVuelo['efecto'],
  fechaCreacion = '22/10/2026 09:40',
): PromocionDeVuelo => ({ id, porcentaje, efecto, fechaCreacion });

/** Criterio 8: dos activas y dos desactivadas, como HU13-V4. */
const vuelo: PromocionesVuelo = {
  codigo: 1009,
  estado: 'PROGRAMADO',
  tipo: 'INTERNACIONAL',
  origen: 'Bogotá',
  destino: 'Miami',
  salida: { instante: 'x', fecha: '05/11/2026', hora: '06:50', ciudad: 'Bogotá', zona: 'UTC-5' },
  costoEconomica: 1290000,
  costoPrimera: 3100000,
  agotado: false,
  precio: { porcentaje: 10, ECONOMICA: 1161000, PRIMERA: 2790000 },
  promociones: [
    promo('a', 10, 'APLICA'),
    promo('b', 5, 'SIN_EFECTO', '18/10/2026 16:05'),
    promo('c', 15, 'DESACTIVADA', '20/10/2026 11:30'),
    promo('d', 8, 'DESACTIVADA', '12/10/2026 08:15'),
  ],
};

const creada: PromocionCreada = {
  id: 'n1',
  codigo: 1009,
  origen: 'Bogotá',
  destino: 'Miami',
  salida: vuelo.salida,
  porcentaje: 25,
  costoEconomica: 210000,
  costoPrimera: 480000,
  precio: { porcentaje: 25, ECONOMICA: 157500, PRIMERA: 360000 },
  aplica: true,
};

describe('PaginaPromociones', () => {
  let fixture: ComponentFixture<PaginaPromociones>;
  const obtener = vi.fn();
  const abrirDialogo = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const qa = (s: string) => Array.from(el().querySelectorAll<HTMLElement>(s));
  const boton = (t: string) =>
    qa('button, a').find((b) => b.textContent?.replace(/\s+/g, ' ').includes(t));

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function abrir(
    respuesta: PromocionesVuelo | HttpErrorResponse,
    opciones: { movil?: boolean; estado?: object } = {},
  ) {
    obtener.mockReset();
    abrirDialogo.mockReset();
    if (respuesta instanceof HttpErrorResponse) {
      obtener.mockRejectedValue(respuesta);
    } else {
      obtener.mockResolvedValue(respuesta);
    }
    history.replaceState(opciones.estado ?? {}, '');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PromocionesApiService, useValue: { obtener } },
        { provide: MatDialog, useValue: { open: abrirDialogo } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ codigo: '1009' })) },
        },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: opciones.movil ?? false, breakpoints: {} }) },
        },
      ],
    });
    fixture = TestBed.createComponent(PaginaPromociones);
    await asentar();
  }

  it('textoEfecto da el texto de cada efecto', () => {
    expect(textoEfecto(promo('a', 10, 'APLICA'), 10)).toBe('La que aplica');
    expect(textoEfecto(promo('b', 5, 'SIN_EFECTO'), 10)).toBe(
      'Sin efecto mientras exista una mayor activa (10 %).',
    );
    expect(textoEfecto(promo('c', 5, 'DESACTIVADA'), 10)).toBe(
      'Desactivada. No se puede reactivar.',
    );
    expect(textoEfecto(promo('d', 5, 'VUELO_NO_PROGRAMADO'), null)).toBe(
      'Sin efecto: el vuelo ya no está programado.',
    );
  });

  it('criterio 8 (HU13-V4): encabezado, precio de hoy, aviso y tabla con efectos', async () => {
    await abrir(vuelo);
    expect(obtener).toHaveBeenCalledWith('1009');
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('h1')?.textContent).toContain('Promociones del vuelo 1009');
    expect(texto()).toContain('Bogotá → Miami · 05/11/2026 · 06:50 · Bogotá, UTC-5');
    expect(texto()).toContain('Precio que ve hoy un cliente');
    const precio = el().querySelector('.precio')!;
    expect(precio.querySelectorAll('strong')[0].textContent).toContain('$ 1.161.000');
    expect(precio.querySelectorAll('strong')[1].textContent).toContain('$ 2.790.000');
    expect(precio.querySelector('s')?.textContent).toContain('$ 1.290.000');
    expect(texto()).toContain('se aplica la de mayor porcentaje');
    expect(texto()).toContain('no se puede reactivar');

    const filas = qa('tr.mat-mdc-row').map((f) => f.textContent?.replace(/\s+/g, ' ') ?? '');
    expect(filas.length).toBe(4);
    expect(filas[0]).toContain('-10 %');
    expect(filas[0]).toContain('Activa');
    expect(filas[0]).toContain('La que aplica');
    expect(filas[0]).toContain('22/10/2026 · 09:40');
    expect(filas[1]).toContain('Sin efecto mientras exista una mayor activa (10 %).');
    expect(filas[2]).toContain('Desactivada');
    expect(filas[2]).toContain('Desactivada. No se puede reactivar.');
    expect(filas[3]).toContain('-8 %');
  });

  it('«Desactivar» solo aparece en las activas, con el nombre accesible del vuelo', async () => {
    await abrir(vuelo);
    const botones = qa('tr.mat-mdc-row button');
    expect(botones.length).toBe(2);
    expect(botones[0].getAttribute('aria-label')).toBe(
      'Desactivar la promoción del 10 % del vuelo 1009',
    );
    const filas = qa('tr.mat-mdc-row');
    expect(filas[2].querySelector('button')).toBeNull();
    expect(filas[3].querySelector('button')).toBeNull();
  });

  it('en móvil las promociones son tarjetas con los mismos datos y acciones', async () => {
    await abrir(vuelo, { movil: true });
    expect(el().querySelector('table')).toBeNull();
    const tarjetas = qa('li.tarjeta');
    expect(tarjetas.length).toBe(4);
    expect(tarjetas[0].textContent).toContain('La que aplica');
    expect(tarjetas[1].textContent).toContain(
      'Sin efecto mientras exista una mayor activa (10 %).',
    );
    expect(qa('li.tarjeta button').length).toBe(2);
  });

  it('un vuelo sin promociones muestra el estado vacío con «Crear promoción»', async () => {
    await abrir({
      ...vuelo,
      promociones: [],
      precio: { porcentaje: null, ECONOMICA: 1290000, PRIMERA: 3100000 },
    });
    expect(texto()).toContain('Este vuelo aún no tiene promociones');
    expect(boton('Crear promoción')).toBeDefined();
  });

  it('m3: un vuelo no programado sin promociones no dice «aún»', async () => {
    await abrir({ ...vuelo, estado: 'CANCELADO', precio: null, promociones: [] });
    expect(texto()).toContain('Este vuelo no tiene promociones');
    expect(texto()).not.toContain('aún');
    expect(boton('Crear promoción')).toBeUndefined();
  });

  it('Pregunta 3: un vuelo no programado es de solo lectura', async () => {
    await abrir({
      ...vuelo,
      estado: 'CANCELADO',
      precio: null,
      promociones: [
        promo('a', 10, 'VUELO_NO_PROGRAMADO'),
        promo('c', 15, 'DESACTIVADA', '20/10/2026 11:30'),
      ],
    });
    expect(el().querySelector('h1 + app-insignia-vuelo')?.textContent).toContain('CANCELADO');
    expect(texto()).toContain('Este vuelo ya no está programado');
    expect(texto()).not.toContain('Precio que ve hoy un cliente');
    expect(boton('Crear promoción')).toBeUndefined();
    expect(qa('tr.mat-mdc-row button').length).toBe(0);
    expect(texto()).toContain('Sin efecto: el vuelo ya no está programado.');
  });

  it('un vuelo inexistente (404) muestra un estado vacío con enlace a la lista', async () => {
    await abrir(new HttpErrorResponse({ status: 404, error: { codigo: 'NO_ENCONTRADO' } }));
    expect(texto()).toContain('No encontramos ese vuelo');
    expect(boton('Volver a la lista')?.getAttribute('href')).toBe('/admin/vuelos');
  });

  it('un error de red muestra el aviso y «Reintentar» vuelve a pedir', async () => {
    await abrir(new HttpErrorResponse({ status: 0 }));
    expect(texto()).toContain('No hay conexión con el servidor.');
    obtener.mockResolvedValue(vuelo);
    boton('Reintentar')?.click();
    await asentar();
    expect(obtener).toHaveBeenCalledTimes(2);
    expect(texto()).toContain('Promociones del vuelo 1009');
  });

  it('criterio 1 (HU13-V5): con `creada` en el estado muestra el resultado con los precios finales', async () => {
    await abrir(vuelo, { estado: { creada } });
    expect(el().querySelector('h1')?.textContent).toContain('Promoción creada');
    expect(texto()).toContain('1009 · Bogotá → Miami');
    expect(texto()).toContain('05/11/2026 · 06:50 · Bogotá, UTC-5');
    expect(texto()).toContain('25 %');
    const fuertes = qa('.resultado strong').map((s) => s.textContent);
    expect(fuertes.some((t) => t?.includes('$ 157.500'))).toBe(true);
    expect(fuertes.some((t) => t?.includes('$ 360.000'))).toBe(true);
    expect(texto()).toContain('ya aparece en noticias');
    expect(texto()).not.toContain('no tiene efecto por ahora');
    expect(boton('Volver a la lista')?.getAttribute('href')).toBe('/admin/vuelos');
    // Recargar muestra la lista: el estado ya no está en el historial.
    expect((history.state as Record<string, unknown>)['creada']).toBeUndefined();
  });

  it('Pregunta 4: si la nueva no tiene efecto, el resultado lo dice con el precio vigente', async () => {
    await abrir(vuelo, {
      estado: {
        creada: {
          ...creada,
          porcentaje: 5,
          aplica: false,
          precio: { porcentaje: 10, ECONOMICA: 189000, PRIMERA: 432000 },
        },
      },
    });
    expect(texto()).toContain('Esta promoción no tiene efecto por ahora');
    expect(texto()).toContain('Ya hay una activa del 10 %');
  });

  it('«Ver promociones del vuelo» muestra la lista en la misma página', async () => {
    await abrir(vuelo, { estado: { creada } });
    boton('Ver promociones del vuelo')?.click();
    await asentar();
    expect(el().querySelector('h1')?.textContent).toContain('Promociones del vuelo 1009');
    expect(qa('tr.mat-mdc-row').length).toBe(4);
  });

  it('un estado `creada` de otro vuelo se ignora', async () => {
    await abrir(vuelo, { estado: { creada: { ...creada, codigo: 2000 } } });
    expect(el().querySelector('h1')?.textContent).toContain('Promociones del vuelo 1009');
  });

  it('«Crear promoción» abre el diálogo y, al crear, muestra el resultado y recarga', async () => {
    await abrir(vuelo);
    abrirDialogo.mockReturnValue({ afterClosed: () => of(creada) });
    boton('Crear promoción')?.click();
    await asentar();
    expect(abrirDialogo).toHaveBeenCalledTimes(1);
    expect(abrirDialogo.mock.calls[0][1].data).toEqual({ codigo: 1009 });
    expect(el().querySelector('h1')?.textContent).toContain('Promoción creada');
    expect(obtener).toHaveBeenCalledTimes(2);
  });

  it('criterio 6: «Desactivar» abre el diálogo con el vuelo y la promoción; al confirmar recarga y avisa', async () => {
    await abrir(vuelo);
    const respuesta = {
      id: 'a',
      codigo: 1009,
      precio: { porcentaje: 5, ECONOMICA: 1225500, PRIMERA: 2945000 },
    };
    abrirDialogo.mockReturnValue({ afterClosed: () => of(respuesta) });
    qa('tr.mat-mdc-row button')[0].click();
    await asentar();
    const datos = abrirDialogo.mock.calls[0][1].data;
    expect(datos.promocion.id).toBe('a');
    expect(datos.vuelo.codigo).toBe(1009);
    expect(abrirDialogo.mock.calls[0][1].disableClose).toBe(true);
    expect(obtener).toHaveBeenCalledTimes(2);
    expect(texto()).toContain('Promoción del 10 % desactivada.');
    expect(texto()).toContain('Ahora aplica la del 5 %.');
  });

  it('si el diálogo se cierra sin confirmar, no se recarga', async () => {
    await abrir(vuelo);
    abrirDialogo.mockReturnValue({ afterClosed: () => of(undefined) });
    qa('tr.mat-mdc-row button')[0].click();
    await asentar();
    expect(obtener).toHaveBeenCalledTimes(1);
    expect(texto()).not.toContain('desactivada.');
  });

  it('si el diálogo pide recargar (409), vuelve a pedir los datos sin aviso de éxito', async () => {
    await abrir(vuelo);
    abrirDialogo.mockReturnValue({ afterClosed: () => of('recargar') });
    qa('tr.mat-mdc-row button')[0].click();
    await asentar();
    expect(obtener).toHaveBeenCalledTimes(2);
    expect(el().querySelector('.exito')).toBeNull();
  });
});
