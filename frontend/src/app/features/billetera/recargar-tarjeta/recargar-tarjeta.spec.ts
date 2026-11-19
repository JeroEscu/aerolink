import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import { Billetera, Tarjeta } from '../../../core/modelos/billetera';
import { montoValido, RecargarTarjeta } from './recargar-tarjeta';

const tarjeta = (parcial: Partial<Tarjeta> = {}): Tarjeta => ({
  id: 't1',
  tipo: 'DEBITO',
  ultimos4: '4417',
  titular: 'Camila Restrepo',
  vencimiento: '2028-08',
  vencida: false,
  saldo: '1485000',
  ...parcial,
});

const billetera = (tarjetas: Tarjeta[], menorDeEdad = false): Billetera => ({
  menorDeEdad,
  tarjetas,
});

function errorApi(estado: number, codigo: string, mensaje: string, errores?: object[]) {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, errores },
  });
}

describe('RecargarTarjeta', () => {
  let fixture: ComponentFixture<unknown>;
  let anfitrion: HTMLElement;
  const consultar = vi.fn();
  const recargar = vi.fn();
  const abrirDialogo = vi.fn();

  const el = () => anfitrion;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  /** Valor de una fila del resumen («Recarga», «Saldo que quedará»…). */
  const fila = (etiqueta: string) =>
    Array.from(el().querySelectorAll('.resumen .fila'))
      .find((f) => f.querySelector('dt')?.textContent?.trim() === etiqueta)
      ?.querySelector('dd')
      ?.textContent?.trim();
  const boton = () => q<HTMLButtonElement>('button[type="submit"]')!;

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function abrir(
    respuesta: Billetera | Error,
    confirmacion: boolean | null = true,
    id = 't1',
  ) {
    consultar.mockReset();
    recargar.mockReset();
    abrirDialogo.mockReset();
    if (respuesta instanceof Error) {
      consultar.mockRejectedValue(respuesta);
    } else {
      consultar.mockResolvedValue(respuesta);
    }
    abrirDialogo.mockReturnValue({ afterClosed: () => of(confirmacion ?? undefined) });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'billetera/tarjetas/:id/recargar', component: RecargarTarjeta }]),
        { provide: BilleteraApiService, useValue: { consultar, recargar } },
        { provide: MatDialog, useValue: { open: abrirDialogo } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/billetera/tarjetas/${id}/recargar`, RecargarTarjeta);
    fixture = harness.fixture;
    anfitrion = harness.routeNativeElement as HTMLElement;
    await asentar();
  }

  async function escribir(valor: string): Promise<void> {
    const campo = q<HTMLInputElement>('#monto')!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await asentar();
  }

  async function pulsarRecargar(): Promise<void> {
    boton().click();
    await asentar();
  }

  it('muestra la miga, la tarjeta con su saldo, el campo con su ayuda y el resumen en blanco (HU21-V1)', async () => {
    await abrir(billetera([tarjeta()]));
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(q('h1')?.textContent).toContain('Recargar tarjeta');
    expect(q('a.miga')?.getAttribute('href')).toBe('/billetera');
    expect(texto()).toContain('Débito •••• 4417');
    expect(texto()).toContain('Camila Restrepo · Vence 08/2028');
    expect(q('.tarjeta__saldo')?.textContent).toContain('$ 1.485.000');
    expect(texto()).toContain('Monto a recargar');
    expect(texto()).toContain('Entre $ 10.000 y $ 50.000.000 por recarga.');
    expect(fila('Recarga')).toBe('—');
    expect(fila('Saldo que quedará')).toBe('—');
    expect(boton().textContent).toContain('Recargar');
    expect(boton().disabled).toBe(false);
  });

  it('el resumen se actualiza en vivo y el monto se muestra con miles', async () => {
    await abrir(billetera([tarjeta()]));
    await escribir('200000');
    expect(q<HTMLInputElement>('#monto')!.value).toBe('200.000');
    expect(fila('Recarga')).toBe('+ $ 200.000');
    expect(fila('Saldo que quedará')).toBe('$ 1.685.000');
    expect(boton().disabled).toBe(false);
  });

  it.each(['9999', '50000001'])(
    'A21.3 en el frontend: el monto %s da el error en el campo, «Recargar» queda deshabilitado y el resumen en «—»',
    async (valor) => {
      await abrir(billetera([tarjeta()]));
      await escribir(valor);
      q<HTMLInputElement>('#monto')!.dispatchEvent(new Event('blur'));
      await asentar();
      expect(texto()).toContain('El monto debe estar entre $ 10.000 y $ 50.000.000.');
      expect(boton().disabled).toBe(true);
      expect(fila('Saldo que quedará')).toBe('—');
      expect(abrirDialogo).not.toHaveBeenCalled();
    },
  );

  it('A21.4: un monto que pasa del saldo máximo da el aviso con lo que se puede sumar y deshabilita «Recargar»', async () => {
    await abrir(billetera([tarjeta({ id: 't2', saldo: '999950000' })]), true, 't2');
    await escribir('100000');
    const aviso = q('app-aviso.aviso--error');
    expect(aviso?.textContent).toContain('La recarga supera el saldo máximo.');
    expect(aviso?.textContent).toContain('Una tarjeta no puede tener más de $ 999.999.999.');
    expect(aviso?.textContent).toContain('A esta tarjeta puedes sumarle hasta $ 49.999.');
    expect(boton().disabled).toBe(true);
    expect(fila('Recarga')).toBe('—');
    expect(fila('Saldo que quedará')).toBe('—');
    // Lo que falta, si es al menos 10.000, se acepta: 49.999 deja el saldo en el máximo.
    await escribir('49999');
    expect(q('app-aviso.aviso--error')).toBeNull();
    expect(boton().disabled).toBe(false);
    expect(fila('Saldo que quedará')).toBe('$ 999.999.999');
  });

  it('con el campo vacío, «Recargar» muestra el error de obligatorio y no abre el diálogo', async () => {
    await abrir(billetera([tarjeta()]));
    await pulsarRecargar();
    expect(texto()).toContain('Este campo es obligatorio.');
    expect(abrirDialogo).not.toHaveBeenCalled();
    expect(recargar).not.toHaveBeenCalled();
  });

  it('A21.2: cerrar el diálogo sin confirmar no llama a la API', async () => {
    await abrir(billetera([tarjeta()]), false);
    await escribir('200000');
    await pulsarRecargar();
    expect(abrirDialogo).toHaveBeenCalledTimes(1);
    expect(recargar).not.toHaveBeenCalled();
  });

  it('A21.2: cerrar el diálogo con Esc (sin resultado) tampoco llama a la API', async () => {
    await abrir(billetera([tarjeta()]), null);
    await escribir('200000');
    await pulsarRecargar();
    expect(abrirDialogo).toHaveBeenCalledTimes(1);
    expect(recargar).not.toHaveBeenCalled();
  });

  it('el diálogo recibe la tarjeta y el monto, y al confirmar recarga y va a la billetera con el aviso', async () => {
    await abrir(billetera([tarjeta()]));
    recargar.mockResolvedValue({
      tarjeta: tarjeta({ saldo: '1685000' }),
      movimiento: {},
    });
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await escribir('200000');
    await pulsarRecargar();
    expect(abrirDialogo.mock.calls[0][1].data).toEqual({ tarjeta: tarjeta(), monto: 200000 });
    expect(recargar).toHaveBeenCalledWith('t1', 200000);
    expect(navegar).toHaveBeenCalledWith(['/billetera'], {
      queryParams: { tarjeta: 't1' },
      state: {
        aviso: {
          titulo: 'Recarga hecha.',
          texto: 'Sumaste $ 200.000 a Débito •••• 4417. Saldo nuevo: $ 1.685.000.',
        },
      },
    });
  });

  it('mientras procesa, «Recargar» queda deshabilitado con «Recargando…»', async () => {
    await abrir(billetera([tarjeta()]));
    let terminar: (r: unknown) => void = () => undefined;
    recargar.mockReturnValue(new Promise((r) => (terminar = r)));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await escribir('200000');
    await pulsarRecargar();
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toContain('Recargando…');
    expect(boton().getAttribute('aria-busy')).toBe('true');
    terminar({ tarjeta: tarjeta({ saldo: '1685000' }), movimiento: {} });
    await asentar();
  });

  it('un 409 va en un aviso de error con el mensaje del servidor y se puede volver a intentar', async () => {
    await abrir(billetera([tarjeta()]));
    recargar.mockRejectedValue(
      errorApi(409, 'SALDO_MAXIMO', 'La recarga supera el saldo máximo. No se cobró nada.'),
    );
    await escribir('200000');
    await pulsarRecargar();
    expect(q('app-aviso.aviso--error')?.textContent).toContain(
      'La recarga supera el saldo máximo. No se cobró nada.',
    );
    expect(boton().disabled).toBe(false);
  });

  it('un 400 del monto va en el campo', async () => {
    await abrir(billetera([tarjeta()]));
    recargar.mockRejectedValue(
      errorApi(400, 'VALIDACION', 'Datos no válidos.', [
        { campo: 'monto', mensaje: 'Monto rechazado por el servidor.' },
      ]),
    );
    await escribir('200000');
    await pulsarRecargar();
    expect(texto()).toContain('Monto rechazado por el servidor.');
    expect(q('app-aviso.aviso--error')).toBeNull();
  });

  it('A21.5: una tarjeta vencida no tiene formulario y dice que no se puede recargar', async () => {
    await abrir(billetera([tarjeta({ vencida: true })]));
    expect(q('form')).toBeNull();
    expect(texto()).toContain('No se puede recargar una tarjeta vencida.');
    expect(q('a[href="/billetera"].mat-mdc-outlined-button')).not.toBeNull();
  });

  it('una tarjeta que no está en la lista dice «No encontramos esa tarjeta.» con el enlace de volver', async () => {
    await abrir(billetera([tarjeta()]), true, 'otra');
    expect(q('form')).toBeNull();
    expect(texto()).toContain('No encontramos esa tarjeta.');
    expect(q('a[href="/billetera"].mat-mdc-outlined-button')).not.toBeNull();
  });

  it('el 404 del backend al recargar también lleva a «No encontramos esa tarjeta.»', async () => {
    await abrir(billetera([tarjeta()]));
    recargar.mockRejectedValue(errorApi(404, 'NO_ENCONTRADO', 'No existe.'));
    await escribir('200000');
    await pulsarRecargar();
    expect(texto()).toContain('No encontramos esa tarjeta.');
  });

  it('A21.6: el cliente menor de edad ve aviso-menor, sin formulario', async () => {
    await abrir(billetera([tarjeta()], true));
    expect(q('app-aviso-menor')).not.toBeNull();
    expect(q('form')).toBeNull();
    expect(el().querySelectorAll('h1').length).toBe(1);
  });

  it('un 403 de menor de edad al recargar cambia el formulario por el aviso', async () => {
    await abrir(billetera([tarjeta()]));
    recargar.mockRejectedValue(errorApi(403, 'MENOR_DE_EDAD', 'Debes ser mayor de edad.'));
    await escribir('200000');
    await pulsarRecargar();
    expect(q('app-aviso-menor')).not.toBeNull();
    expect(q('form')).toBeNull();
  });

  it('si la consulta falla muestra el error con «Reintentar»', async () => {
    await abrir(new Error('x'));
    expect(q('.carga-error [role="alert"]')).not.toBeNull();
    consultar.mockResolvedValue(billetera([tarjeta()]));
    q<HTMLButtonElement>('.carga-error button')?.click();
    await asentar();
    expect(q('form')).not.toBeNull();
  });
});

describe('montoValido', () => {
  const control = (valor: string) => ({ value: valor }) as never;

  it.each([
    ['', 'required'],
    ['9.999', 'monto'],
    ['10.000', null],
    ['50.000.000', null],
    ['50.000.001', 'monto'],
  ])('«%s»', (valor, clave) => {
    const r = montoValido(control(valor));
    expect(r === null ? null : Object.keys(r)[0]).toBe(clave);
  });
});
