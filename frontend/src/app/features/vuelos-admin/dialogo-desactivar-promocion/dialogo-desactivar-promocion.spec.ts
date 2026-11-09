import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { PromocionDeVuelo, PromocionesVuelo } from '../../../core/modelos/promocion';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';
import { DialogoDesactivarPromocion } from './dialogo-desactivar-promocion';

const p = (
  id: string,
  porcentaje: number,
  efecto: PromocionDeVuelo['efecto'],
): PromocionDeVuelo => ({
  id,
  porcentaje,
  efecto,
  fechaCreacion: '22/10/2026 09:40',
});

function vueloCon(promociones: PromocionDeVuelo[]): PromocionesVuelo {
  return {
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
    promociones,
  };
}

describe('DialogoDesactivarPromocion', () => {
  const desactivar = vi.fn();
  const close = vi.fn();

  beforeEach(() => {
    desactivar.mockReset();
    close.mockReset();
  });

  function abrir(vuelo: PromocionesVuelo, promocion: PromocionDeVuelo) {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { vuelo, promocion } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: PromocionesApiService, useValue: { desactivar } },
      ],
    });
    const fixture = TestBed.createComponent(DialogoDesactivarPromocion);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const texto = () => (el.textContent ?? '').replace(/\s+/g, ' ');
    const boton = (t: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(t));
    const asentar = async () => {
      await new Promise((r) => setTimeout(r, 0));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, texto, boton, asentar };
  }

  const diez = p('a', 10, 'APLICA');
  const cinco = p('b', 5, 'SIN_EFECTO');

  it('HU13-V6: título, que no se reactiva y cuál pasa a aplicar con sus precios', () => {
    const { texto, el } = abrir(vueloCon([diez, cinco]), diez);
    expect(texto()).toContain('¿Desactivar la promoción del 10 % del vuelo 1009?');
    expect(el.querySelector('h2')?.textContent).toBe(
      '¿Desactivar la promoción del 10 % del vuelo 1009?',
    );
    expect(texto()).toContain('no se podrá reactivar');
    expect(texto()).toContain('Quedará activa la promoción del 5 %');
    expect(texto()).toContain('económica $ 1.225.500');
    expect(texto()).toContain('primera clase $ 2.945.000');
    expect(texto()).toContain('Las reservas y compras anteriores no cambian.');
  });

  it('criterio 6: si es la única activa, el vuelo queda sin promoción', () => {
    const { texto } = abrir(vueloCon([diez, p('c', 15, 'DESACTIVADA')]), diez);
    expect(texto()).toContain('El vuelo queda sin promoción');
  });

  it('una activa sin efecto avisa que el precio no cambia', () => {
    const { texto } = abrir(vueloCon([diez, cinco]), cinco);
    expect(texto()).toContain('el precio que ven los clientes no cambia');
    expect(texto()).not.toContain('Quedará activa');
  });

  it('el foco inicial queda en «No desactivar»', () => {
    const { boton } = abrir(vueloCon([diez]), diez);
    expect(boton('No desactivar')?.hasAttribute('cdkFocusInitial')).toBe(true);
  });

  it('«Sí, desactivar» llama a la API con vuelo y promoción y cierra con la respuesta', async () => {
    const respuesta = { id: 'a', codigo: 1009, precio: { porcentaje: 5 } };
    desactivar.mockResolvedValue(respuesta);
    const { boton, asentar } = abrir(vueloCon([diez, cinco]), diez);
    boton('Sí, desactivar')?.click();
    await asentar();
    expect(desactivar).toHaveBeenCalledWith(1009, 'a');
    expect(close).toHaveBeenCalledWith(respuesta);
  });

  it('«No desactivar» cierra sin resultado', () => {
    const { boton } = abrir(vueloCon([diez]), diez);
    boton('No desactivar')?.click();
    expect(close).toHaveBeenCalledWith(undefined);
    expect(desactivar).not.toHaveBeenCalled();
  });

  it('un 409 muestra el mensaje y la única salida es recargar la página', async () => {
    desactivar.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: {
          codigo: 'PROMOCION_DESACTIVADA',
          mensaje: 'Esta promoción ya estaba desactivada.',
        },
      }),
    );
    const { texto, boton, asentar } = abrir(vueloCon([diez]), diez);
    boton('Sí, desactivar')?.click();
    await asentar();
    expect(texto()).toContain('Esta promoción ya estaba desactivada.');
    expect(boton('Sí, desactivar')).toBeUndefined();
    boton('Recargar página')?.click();
    expect(close).toHaveBeenCalledWith('recargar');
  });

  it('un error de red muestra el aviso y permite reintentar', async () => {
    desactivar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const { texto, boton, asentar } = abrir(vueloCon([diez]), diez);
    boton('Sí, desactivar')?.click();
    await asentar();
    expect(texto()).toContain('No hay conexión con el servidor.');
    expect(boton('Reintentar')).toBeDefined();
    expect(close).not.toHaveBeenCalled();
  });
});
