import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { PromocionesVuelo } from '../../../core/modelos/promocion';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';
import {
  DialogoCrearPromocion,
  MENSAJE_NO_PROGRAMADO,
  MENSAJE_PORCENTAJE,
  porcentajeValido,
} from './dialogo-crear-promocion';

const vuelo: PromocionesVuelo = {
  codigo: 1011,
  estado: 'PROGRAMADO',
  tipo: 'NACIONAL',
  origen: 'Pereira',
  destino: 'Bogotá',
  salida: { instante: 'x', fecha: '30/10/2026', hora: '07:00', ciudad: 'Pereira', zona: 'UTC-5' },
  costoEconomica: 210000,
  costoPrimera: 480000,
  agotado: false,
  precio: { porcentaje: null, ECONOMICA: 210000, PRIMERA: 480000 },
  promociones: [],
};

describe('DialogoCrearPromocion', () => {
  const obtener = vi.fn();
  const crearApi = vi.fn();
  const close = vi.fn();

  beforeEach(() => {
    obtener.mockReset();
    crearApi.mockReset();
    close.mockReset();
  });

  async function abrir(respuesta: PromocionesVuelo | Error = vuelo) {
    if (respuesta instanceof Error) {
      obtener.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    } else {
      obtener.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { codigo: 1011 } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: PromocionesApiService, useValue: { obtener, crear: crearApi } },
      ],
    });
    const fixture = TestBed.createComponent(DialogoCrearPromocion);
    const el = fixture.nativeElement as HTMLElement;
    const asentar = async () => {
      await new Promise((r) => setTimeout(r, 0));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await asentar();
    const texto = () => (el.textContent ?? '').replace(/\s+/g, ' ');
    const boton = (t: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(t));
    const escribir = async (valor: string) => {
      const campo = el.querySelector<HTMLInputElement>('input')!;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      await asentar();
    };
    return { el, texto, boton, escribir, asentar };
  }

  it('porcentajeValido acepta enteros de 1 a 90 y rechaza lo demás', () => {
    for (const v of ['1', '25', '90', ' 10 ']) {
      expect(porcentajeValido(v)).not.toBeNull();
    }
    for (const v of ['', '0', '91', '12,5', '12.5', 'abc', '-5', '1e1']) {
      expect(porcentajeValido(v)).toBeNull();
    }
  });

  it('HU13-V1: carga el vuelo, muestra el resumen y deja Crear inactivo hasta escribir', async () => {
    const { texto, boton } = await abrir();
    expect(obtener).toHaveBeenCalledWith(1011);
    expect(texto()).toContain('Crear promoción del vuelo 1011');
    expect(texto()).toContain('Pereira → Bogotá');
    expect(texto()).toContain('30/10/2026 · 07:00 · Pereira, UTC-5 · Código 1011');
    expect(texto()).toContain('Número entero de 1 a 90. Aplica a las dos clases.');
    expect(texto()).toContain('Escribe un porcentaje válido');
    expect(boton('Crear promoción')?.disabled).toBe(true);
  });

  it('criterio 5: la vista previa muestra los dos precios finales redondeados', async () => {
    const { el, escribir, texto } = await abrir();
    await escribir('25');
    expect(texto()).toContain('Así lo verán los clientes');
    const filas = Array.from(el.querySelectorAll('.vista__clase'));
    expect(filas[0].querySelector('s')?.textContent).toContain('$210.000');
    expect(filas[0].querySelector('strong')?.textContent).toContain('$157.500');
    expect(filas[1].querySelector('s')?.textContent).toContain('$480.000');
    expect(filas[1].querySelector('strong')?.textContent).toContain('$360.000');
    expect(filas[0].textContent).toContain('-25 %');
  });

  it.each(['', '0', '91', '12,5', 'abc'])(
    'criterio 2: «%s» marca el error y deja Crear inactivo',
    async (valor) => {
      const { el, boton, escribir, texto } = await abrir();
      await escribir('5');
      await escribir(valor);
      expect(texto()).toContain(MENSAJE_PORCENTAJE);
      expect(el.querySelector('.campo__error mat-icon')).not.toBeNull();
      expect(boton('Crear promoción')?.disabled).toBe(true);
    },
  );

  it.each(['1', '90'])('criterio 2: con %s se puede crear', async (valor) => {
    const { boton, escribir, texto } = await abrir();
    await escribir(valor);
    expect(texto()).not.toContain(MENSAJE_PORCENTAJE);
    expect(boton('Crear promoción')?.disabled).toBe(false);
  });

  it('criterio 1: crear envía el porcentaje y cierra con la promoción creada', async () => {
    const creada = { id: 'p1', codigo: 1011, porcentaje: 25, aplica: true };
    crearApi.mockResolvedValue(creada);
    const { boton, escribir, asentar } = await abrir();
    await escribir('25');
    boton('Crear promoción')?.click();
    await asentar();
    expect(crearApi).toHaveBeenCalledWith(1011, 25);
    expect(close).toHaveBeenCalledWith(creada);
  });

  it('Pregunta 4: con una activa mayor muestra su precio y el aviso de que esta no tendrá efecto', async () => {
    const { el, escribir, texto } = await abrir({
      ...vuelo,
      precio: { porcentaje: 30, ECONOMICA: 147000, PRIMERA: 336000 },
    });
    await escribir('10');
    expect(texto()).toContain('Ya hay una promoción activa del 30 %');
    expect(texto()).toContain('esta no tendrá efecto mientras siga activa');
    expect(el.querySelector('.vista__clase strong')?.textContent).toContain('$147.000');
    expect(el.querySelector('.vista__clase .promo')?.textContent).toContain('-30 %');
  });

  it('con una activa menor aplica la nueva y no muestra el aviso', async () => {
    const { el, escribir, texto } = await abrir({
      ...vuelo,
      precio: { porcentaje: 5, ECONOMICA: 199500, PRIMERA: 456000 },
    });
    await escribir('25');
    expect(texto()).not.toContain('Ya hay una promoción activa');
    expect(el.querySelector('.vista__clase strong')?.textContent).toContain('$157.500');
  });

  it('criterio 4 (HU13-V2): vuelo agotado muestra el aviso y se puede crear', async () => {
    const { texto, boton, escribir } = await abrir({ ...vuelo, agotado: true });
    expect(texto()).toContain('Este vuelo está agotado');
    expect(texto()).toContain('Puedes crear la promoción de todos modos');
    expect(texto()).toContain('Agotado');
    await escribir('10');
    expect(boton('Crear promoción')?.disabled).toBe(false);
  });

  it('criterio 3 (HU13-V3): vuelo REALIZADO muestra el error, campo y Crear inactivos y «Cerrar»', async () => {
    const { el, texto, boton } = await abrir({ ...vuelo, estado: 'REALIZADO', precio: null });
    expect(texto()).toContain(MENSAJE_NO_PROGRAMADO);
    expect(el.querySelector('app-aviso.aviso--error')).not.toBeNull();
    expect(el.querySelector('input')?.disabled).toBe(true);
    expect(boton('Crear promoción')?.disabled).toBe(true);
    expect(boton('Cerrar')).toBeDefined();
    expect(boton('Cancelar')).toBeUndefined();
  });

  it('criterio 3: un 409 al crear muestra el mensaje de la API y bloquea el diálogo', async () => {
    crearApi.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { codigo: 'VUELO_NO_EDITABLE', mensaje: MENSAJE_NO_PROGRAMADO },
      }),
    );
    const { el, boton, escribir, asentar, texto } = await abrir();
    await escribir('25');
    boton('Crear promoción')?.click();
    await asentar();
    expect(texto()).toContain(MENSAJE_NO_PROGRAMADO);
    expect(el.querySelector('input')?.disabled).toBe(true);
    expect(boton('Crear promoción')?.disabled).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('un error de red al crear muestra el aviso y deja intentar de nuevo', async () => {
    crearApi.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const { boton, escribir, asentar, texto } = await abrir();
    await escribir('25');
    boton('Crear promoción')?.click();
    await asentar();
    expect(texto()).toContain('No hay conexión con el servidor.');
    expect(boton('Crear promoción')?.disabled).toBe(false);
  });

  it('un error de red al cargar muestra el aviso con «Reintentar»', async () => {
    const { texto, boton, asentar } = await abrir(new Error('red'));
    expect(texto()).toContain('No hay conexión con el servidor.');
    obtener.mockResolvedValue(vuelo);
    boton('Reintentar')?.click();
    await asentar();
    expect(obtener).toHaveBeenCalledTimes(2);
    expect(texto()).toContain('Pereira → Bogotá');
  });

  it('el foco inicial queda en el campo de porcentaje al terminar de cargar', async () => {
    const { el } = await abrir();
    expect(document.activeElement).toBe(el.querySelector('input'));
  });
});

describe('DialogoCrearPromocion con MatDialog real', () => {
  async function abrirReal(estado: PromocionesVuelo['estado']) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PromocionesApiService,
          useValue: { obtener: vi.fn().mockResolvedValue({ ...vuelo, estado }), crear: vi.fn() },
        },
      ],
    });
    const ref = TestBed.inject(MatDialog).open(DialogoCrearPromocion, { data: { codigo: 1011 } });
    const resultados: unknown[] = [];
    ref.afterClosed().subscribe((r) => resultados.push(r));
    await vi.waitFor(() =>
      expect(
        document.querySelector('mat-dialog-container input, mat-dialog-container .aviso--error'),
      ).not.toBeNull(),
    );
    return resultados;
  }

  const pulsar = (texto: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button'))
      .find((b) => b.textContent?.includes(texto))
      ?.click();

  it('«Cancelar» cierra sin resultado', async () => {
    const resultados = await abrirReal('PROGRAMADO');
    pulsar('Cancelar');
    await vi.waitFor(() => expect(resultados).toEqual([undefined]));
  });

  it('«Cerrar» cierra sin resultado', async () => {
    const resultados = await abrirReal('REALIZADO');
    pulsar('Cerrar');
    await vi.waitFor(() => expect(resultados).toEqual([undefined]));
  });
});
