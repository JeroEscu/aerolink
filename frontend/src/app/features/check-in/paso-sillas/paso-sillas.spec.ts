import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { ViajeroCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { AbrirMapaSillas } from '../mapa-sillas/abrir-mapa-sillas';
import { PasoSillas } from './paso-sillas';

function errorApi(estado: number, codigo: string, mensaje: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, ruta: '/api/check-in/confirmar', fecha: '' },
  });
}

describe('PasoSillas (HU23-V6, V10; HU24-V5)', () => {
  const confirmar = vi.fn();
  let estado: EstadoCheckin;
  const abrir = vi.fn();
  let fixture: ReturnType<typeof TestBed.createComponent<PasoSillas>>;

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

  async function montar(viajeros?: ViajeroCheckin[]): Promise<void> {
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
    fixture = TestBed.createComponent(PasoSillas);
    await asentar();
  }

  beforeEach(() => {
    confirmar.mockReset();
    abrir.mockReset();
    TestBed.configureTestingModule({
      providers: [
        EstadoCheckin,
        { provide: CheckInApiService, useValue: { confirmar } },
        { provide: AbrirMapaSillas, useValue: { abrir } },
      ],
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

  it('cada viajero tiene su «Cambiar silla» y la ayuda explica que es un solo cambio', async () => {
    await montar();
    expect(cambiarBtns()).toHaveLength(2);
    expect(texto()).toContain(
      'Tu silla queda apartada. Puedes cambiarla una sola vez antes de confirmar.',
    );
  });

  it('«Cambiar silla» abre el mapa con el token, el viajero y el vuelo', async () => {
    abrir.mockResolvedValue(undefined);
    await montar();
    cambiarBtns()[1].click();
    await asentar();
    expect(abrir).toHaveBeenCalledWith({
      token: 'token-2',
      viajero: expect.objectContaining({ idTiquete: 't2', silla: '22A' }),
      vuelo: 'Vuelo 1032 · Pereira → Bogotá',
    });
    expect(estado.avisoPaso()).toBeNull();
  });

  it('HU24-V5: si el cambio salió bien, deja la silla nueva, el cambio usado y el aviso de éxito', async () => {
    abrir.mockResolvedValue({
      tipo: 'CAMBIADO',
      token: 'token-9',
      viajero: viajeroCheckin({ idTiquete: 't1', silla: '18D', cambioSillaUsado: true }),
    });
    await montar();
    cambiarBtns()[0].click();
    await asentar();
    expect(estado.token()).toBe('token-9');
    expect(texto()).toContain('18D');
    expect(estado.avisoPaso()).toEqual({
      tipo: 'exito',
      texto: 'Silla cambiada: Camila Restrepo Gil ahora va en la 18D.',
    });
    const [camila, laura] = cambiarBtns();
    expect(camila.getAttribute('aria-disabled')).toBe('true');
    expect(laura.disabled).toBe(false);
  });

  it('si el mapa avisa que el cambio ya estaba usado, marca la fila sin cambiar la silla', async () => {
    abrir.mockResolvedValue({ tipo: 'USADO' });
    await montar();
    cambiarBtns()[0].click();
    await asentar();
    expect(estado.viajeros().find((v) => v.idTiquete === 't1')).toMatchObject({
      silla: '14C',
      cambioSillaUsado: true,
    });
    expect(texto()).toContain('Ya usaste el cambio de silla; no se puede volver a cambiar.');
  });

  it('si el mapa avisa que el token venció, vuelve a empezar con el aviso', async () => {
    abrir.mockResolvedValue({
      tipo: 'VENCIDO',
      mensaje: 'Tu check-in se venció. Busca tu reserva otra vez.',
    });
    await montar();
    cambiarBtns()[0].click();
    await asentar();
    expect(estado.resumen()).toBeNull();
    expect(estado.avisoVencido()).toBe('Tu check-in se venció. Busca tu reserva otra vez.');
  });

  it('si se cancela el mapa no cambia nada', async () => {
    abrir.mockResolvedValue(undefined);
    await montar();
    cambiarBtns()[0].click();
    await asentar();
    expect(estado.viajeros().find((v) => v.idTiquete === 't1')?.silla).toBe('14C');
    expect(estado.avisoPaso()).toBeNull();
  });

  it('HU24-V5: con el cambio usado, «Cambiar silla» queda deshabilitado con el motivo y el otro sigue activo', async () => {
    await montar([
      viajeroCheckin({ idTiquete: 't1', silla: '18D', cambioSillaUsado: true }),
      viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '22A' }),
    ]);
    const [camila, laura] = cambiarBtns();
    expect(camila.disabled || camila.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(camila.getAttribute('aria-describedby')).toBe('cambio-usado-t1');
    expect(el().querySelector('#cambio-usado-t1')?.textContent).toContain(
      'Ya usaste el cambio de silla; no se puede volver a cambiar.',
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
