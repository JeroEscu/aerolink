import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { CheckInIdentificado } from './check-in-identificado';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

function errorApi(estado: number, codigo: string, mensaje: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, ruta: '/api', fecha: '' },
  });
}

describe('CheckInIdentificado', () => {
  const abrirCompra = vi.fn();
  const iniciar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/mis-viajes/${ID}/check-in`, CheckInIdentificado);
    await asentar();
  }

  beforeEach(() => {
    abrirCompra.mockReset();
    iniciar.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'mis-viajes/:id/check-in', component: CheckInIdentificado }]),
        { provide: CheckInApiService, useValue: { abrirCompra, iniciar } },
      ],
    });
  });

  it('pide la compra por su id y muestra el flujo en el paso 1 con «Volver» a Mis viajes', async () => {
    abrirCompra.mockResolvedValue(resumenCheckin({ modalidad: 'IDENTIFICADO' }));
    await abrir();
    expect(abrirCompra).toHaveBeenCalledWith(ID);
    expect(texto()).not.toContain('Paso 1 de 2');
    expect(texto()).not.toContain('Buscar otra reserva');
    const volver = el().querySelector<HTMLAnchorElement>('a.miga')!;
    expect(volver.textContent).toContain('Volver');
    expect(volver.textContent).not.toContain('Mis viajes');
    expect(volver.getAttribute('href')).toBe('/mis-viajes?pestana=compras');
    expect(el().querySelectorAll('h1')).toHaveLength(1);
  });

  it('mientras carga muestra la barra con «Cargando los viajeros…»', async () => {
    abrirCompra.mockReturnValue(new Promise(() => undefined));
    await abrir();
    expect(el().querySelector('mat-progress-bar')?.getAttribute('aria-label')).toBe(
      'Cargando los viajeros…',
    );
    expect(el().querySelector('h1')?.textContent).toContain('Check-in online');
  });

  it('autocompleta el bloque del cliente: marcado, con su documento y su correo, y el chip «Tú»', async () => {
    abrirCompra.mockResolvedValue(
      resumenCheckin({
        modalidad: 'IDENTIFICADO',
        autocompletar: { idTiquete: 't1', documento: '1088000001', correo: 'camila@correo.co' },
      }),
    );
    await abrir();
    expect(el().querySelector<HTMLInputElement>('#documento-t1')?.value).toBe('1088000001');
    expect(el().querySelector<HTMLInputElement>('#correo-t1')?.value).toBe('camila@correo.co');
    expect(el().querySelector('#documento-t2')).toBeNull();
    expect(el().querySelector('.viajero__tu')?.textContent).toContain('Tú');
  });

  it('404: «No encontramos esa compra.» con la salida a Mis viajes', async () => {
    abrirCompra.mockRejectedValue(errorApi(404, 'NO_ENCONTRADO', 'No encontramos esa reserva.'));
    await abrir();
    expect(texto()).toContain('No encontramos esa reserva.');
    expect(texto()).toContain('Volver a Mis viajes');
    expect(el().querySelector('app-flujo-check-in')).toBeNull();
  });

  it('un error de red deja «Reintentar», que vuelve a pedir la compra', async () => {
    abrirCompra.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    abrirCompra.mockResolvedValue(resumenCheckin({ modalidad: 'IDENTIFICADO' }));
    await abrir();
    expect(texto()).toContain('No hay conexión con el servidor.');
    const reintentar = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reintentar'),
    )!;
    reintentar.click();
    await asentar();
    expect(abrirCompra).toHaveBeenCalledTimes(2);
    expect(texto()).not.toContain('Paso 1 de 2');
  });

  it('con un estado no disponible muestra el aviso en lugar de la lista', async () => {
    abrirCompra.mockResolvedValue(
      resumenCheckin({ modalidad: 'IDENTIFICADO', estado: 'CERRADO', viajeros: [] }),
    );
    await abrir();
    expect(texto()).toContain('El check-in ya cerró.');
    expect(texto()).not.toContain('Iniciar check-in');
  });

  it('CHECKIN_VENCIDO al iniciar: vuelve a cargar la compra y avisa', async () => {
    abrirCompra.mockResolvedValue(
      resumenCheckin({
        modalidad: 'IDENTIFICADO',
        viajeros: [viajeroCheckin({ idTiquete: 't1' })],
        autocompletar: { idTiquete: 't1', documento: '1088000001', correo: 'camila@correo.co' },
      }),
    );
    iniciar.mockRejectedValue(
      errorApi(409, 'CHECKIN_VENCIDO', 'Tu check-in se venció. Busca tu reserva otra vez.'),
    );
    await abrir();
    el().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await asentar();
    expect(abrirCompra).toHaveBeenCalledTimes(2);
    expect(texto()).toContain('Tu check-in se venció. Busca tu reserva otra vez.');
    expect(texto()).not.toContain('Paso 1 de 2');
  });

  it('en el paso 2, «Volver» es un botón que regresa al paso 1', async () => {
    abrirCompra.mockResolvedValue(resumenCheckin({ modalidad: 'IDENTIFICADO' }));
    await abrir();
    const estado = harness.routeDebugElement!.injector.get(EstadoCheckin);
    estado.alIniciar({ token: 't2', viajeros: [viajeroCheckin({ silla: '14C' })] }, ['t1']);
    await asentar();
    expect(el().querySelector('a.miga')).toBeNull();
    el().querySelector<HTMLButtonElement>('button.miga')!.click();
    await asentar();
    expect(estado.paso()).toBe(1);
    expect(el().querySelector('app-paso-viajeros')).not.toBeNull();
    expect(el().querySelector<HTMLAnchorElement>('a.miga')?.getAttribute('href')).toBe(
      '/mis-viajes?pestana=compras',
    );
  });

  it('mientras carga y con error, «Volver» es el enlace a Mis viajes', async () => {
    abrirCompra.mockReturnValue(new Promise(() => undefined));
    await abrir();
    expect(el().querySelector<HTMLAnchorElement>('a.miga')?.getAttribute('href')).toBe(
      '/mis-viajes?pestana=compras',
    );
  });
});
