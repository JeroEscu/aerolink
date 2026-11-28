import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { ViajeroCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { PasoSillas } from './paso-sillas';

@Component({
  imports: [PasoSillas],
  template: '<app-paso-sillas [conCambio]="conCambio" (cambiar)="alCambiar($event)" />',
})
class Anfitrion {
  conCambio = false;
  alCambiar = vi.fn();
}

function errorApi(estado: number, codigo: string, mensaje: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, ruta: '/api/check-in/confirmar', fecha: '' },
  });
}

describe('PasoSillas (HU23-V6, V10; HU24-V5)', () => {
  const confirmar = vi.fn();
  let estado: EstadoCheckin;
  let fixture: ReturnType<typeof TestBed.createComponent<Anfitrion>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const confirmarBtn = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Confirmar') || b.textContent?.includes('Confirmando'),
    )!;
  const cambiarBtns = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).filter((b) =>
      b.textContent?.includes('Cambiar silla'),
    );

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function montar(conCambio = false, viajeros?: ViajeroCheckin[]): Promise<void> {
    estado.abrir(resumenCheckin());
    estado.alIniciar(
      {
        token: 'token-2',
        viajeros: viajeros ?? [
          viajeroCheckin({ idTiquete: 't1', silla: '14C' }),
          viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '22A' }),
          viajeroCheckin({ idTiquete: 't3', nombre: 'Mateo Gómez', silla: '9B' }),
        ],
      },
      ['t1', 't2'],
    );
    fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.conCambio = conCambio;
    await asentar();
  }

  beforeEach(() => {
    confirmar.mockReset();
    TestBed.configureTestingModule({
      providers: [EstadoCheckin, { provide: CheckInApiService, useValue: { confirmar } }],
    });
    estado = TestBed.inject(EstadoCheckin);
  });

  it('lista solo a los viajeros que se iniciaron, cada uno con su silla en fila y letra', async () => {
    await montar();
    expect(texto()).toContain('Camila Restrepo Gil');
    expect(texto()).toContain('Laura Gómez Ríos');
    expect(texto()).not.toContain('Mateo Gómez');
    expect(texto()).toContain('14C');
    expect(texto()).toContain('22A');
    expect(el().querySelector('.solo-lectores')?.textContent).toContain('Silla');
  });

  it('sin el mapa de sillas no hay «Cambiar silla»; con él, uno por viajero', async () => {
    await montar(false);
    expect(cambiarBtns()).toHaveLength(0);
    expect(texto()).toContain('Tu silla queda apartada hasta que confirmes el check-in.');
    fixture.destroy();
    await montar(true);
    expect(cambiarBtns()).toHaveLength(2);
    expect(texto()).toContain(
      'Tu silla queda apartada. Puedes cambiarla una sola vez antes de confirmar.',
    );
    cambiarBtns()[1].click();
    expect(fixture.componentInstance.alCambiar).toHaveBeenCalledWith(
      expect.objectContaining({ idTiquete: 't2', silla: '22A' }),
    );
  });

  it('HU24-V5: con el cambio usado, «Cambiar silla» queda deshabilitado con el motivo y el otro sigue activo', async () => {
    await montar(true, [
      viajeroCheckin({ idTiquete: 't1', silla: '18D', cambioSillaUsado: true }),
      viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '22A' }),
    ]);
    const [camila, laura] = cambiarBtns();
    expect(camila.disabled || camila.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(camila.getAttribute('aria-describedby')).toBe('cambio-usado-t1');
    expect(el().querySelector('#cambio-usado-t1')?.textContent).toContain(
      'Ya usaste tu único cambio de silla.',
    );
    expect(laura.getAttribute('aria-disabled')).not.toBe('true');
    expect(laura.disabled).toBe(false);
  });

  it('«Confirmar check-in» llama a la API con el token vigente y pasa a la confirmación', async () => {
    confirmar.mockResolvedValue({
      token: 'token-3',
      viajeros: [viajeroCheckin({ idTiquete: 't1', estado: 'HECHO', silla: '14C' })],
    });
    await montar();
    confirmarBtn().click();
    await asentar();
    expect(confirmar).toHaveBeenCalledWith('token-2');
    expect(estado.paso()).toBe(3);
    expect(estado.token()).toBe('token-3');
  });

  it('mientras confirma bloquea el botón con «Confirmando…»', async () => {
    let resolver!: (v: unknown) => void;
    confirmar.mockReturnValue(new Promise((r) => (resolver = r)));
    await montar();
    confirmarBtn().click();
    await asentar();
    expect(confirmarBtn().disabled).toBe(true);
    expect(confirmarBtn().textContent).toContain('Confirmando…');
    resolver({ token: 't', viajeros: [] });
    await asentar();
  });

  it('HU23-V10: si la ventana cerró entre los pasos, avisa, no cambia de paso y no deja confirmar otra vez', async () => {
    const mensaje =
      'El check-in de este vuelo cerró entre un paso y el otro (29/11/2026 a las 09:30, hora de Pereira, UTC-5). No se confirmó ningún pasabordo; tus sillas siguen asignadas.';
    confirmar.mockRejectedValue(errorApi(409, 'CHECKIN_NO_DISPONIBLE', mensaje));
    await montar();
    confirmarBtn().click();
    await asentar();
    expect(estado.paso()).toBe(2);
    expect(estado.avisoPaso()).toMatchObject({
      tipo: 'error',
      titulo: 'No pudimos confirmar tu check-in.',
      texto: mensaje,
    });
    expect(confirmarBtn().disabled).toBe(true);
  });

  it('CHECKIN_VENCIDO: vuelve a empezar con el aviso', async () => {
    confirmar.mockRejectedValue(
      errorApi(409, 'CHECKIN_VENCIDO', 'Tu check-in se venció. Busca tu reserva otra vez.'),
    );
    await montar();
    confirmarBtn().click();
    await asentar();
    expect(estado.resumen()).toBeNull();
    expect(estado.avisoVencido()).toBe('Tu check-in se venció. Busca tu reserva otra vez.');
  });

  it('un error de red deja el aviso y el botón para reintentar', async () => {
    confirmar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await montar();
    confirmarBtn().click();
    await asentar();
    expect(estado.avisoPaso()?.texto).toBe('No hay conexión con el servidor.');
    expect(confirmarBtn().disabled).toBe(false);
  });
});
