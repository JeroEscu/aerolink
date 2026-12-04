import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { CheckInRapido } from './check-in-rapido';

function error(estado: number, codigo: string, mensaje: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, ruta: '/api/check-in/rapido', fecha: '' },
  });
}

describe('CheckInRapido', () => {
  const buscar = vi.fn();
  let fixture: ReturnType<typeof TestBed.createComponent<CheckInRapido>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const campo = (id: string) => el().querySelector<HTMLInputElement>(`#${id}`)!;
  const continuar = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function escribir(codigo: string, documento: string): Promise<void> {
    campo('check-in-codigo').value = codigo;
    campo('check-in-codigo').dispatchEvent(new Event('input'));
    campo('check-in-documento').value = documento;
    campo('check-in-documento').dispatchEvent(new Event('input'));
    await asentar();
  }

  beforeEach(async () => {
    buscar.mockReset();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CheckInApiService, useValue: { buscar } }],
    });
    fixture = TestBed.createComponent(CheckInRapido);
    await asentar();
  });

  it('muestra el formulario con «Código de reserva», «Número de documento» y «Continuar»', () => {
    expect(el().querySelector('h1')?.textContent).toContain('Check-in online');
    expect(el().querySelector('label[for="check-in-codigo"]')?.textContent).toContain(
      'Código de reserva',
    );
    expect(el().querySelector('label[for="check-in-documento"]')?.textContent).toContain(
      'Número de documento',
    );
    expect(texto()).toContain('Una letra y 6 números.');
    expect(texto()).toContain('Cualquiera de tu reserva.');
    expect(continuar().textContent).toContain('Continuar');
    expect(el().querySelector('img')?.getAttribute('alt')).toBe('');
  });

  it('con los dos campos vacíos muestra «Faltan datos.» y el error de cada campo, sin llamar a la API', async () => {
    continuar().click();
    await asentar();
    expect(buscar).not.toHaveBeenCalled();
    expect(texto()).toContain('Faltan datos.');
    expect(texto()).toContain('Ingresa el código de reserva.');
    expect(texto()).toContain('Ingresa el número de documento.');
    // El foco va al primer campo inválido.
    expect(document.activeElement).toBe(campo('check-in-codigo'));
  });

  it('con un código mal escrito dice el formato, sin llamar a la API', async () => {
    await escribir('R12', '1088000002');
    continuar().click();
    await asentar();
    expect(buscar).not.toHaveBeenCalled();
    expect(texto()).toContain('Escribe el código de tu reserva, por ejemplo R000123.');
    expect(texto()).not.toContain('Faltan datos.');
  });

  it('manda el código y el documento normalizados y, si lo encuentra, abre el flujo en la misma pantalla', async () => {
    buscar.mockResolvedValue(resumenCheckin());
    await escribir(' r000123 ', ' 1088-000002 ');
    continuar().click();
    await asentar();
    expect(buscar).toHaveBeenCalledWith({ codigoReserva: 'R000123', documento: '1088000002' });
    expect(el().querySelector('app-flujo-check-in')).not.toBeNull();
    expect(el().querySelector('#check-in-codigo')).toBeNull();
    expect(texto()).not.toContain('Paso 1 de 2');
    expect(texto()).toContain('Camila Restrepo Gil');
  });

  it('mientras busca bloquea «Continuar» con «Comprobando…»', async () => {
    let resolver!: (v: ReturnType<typeof resumenCheckin>) => void;
    buscar.mockReturnValue(new Promise((r) => (resolver = r)));
    await escribir('R000123', '1088000002');
    continuar().click();
    await asentar();
    expect(continuar().disabled).toBe(true);
    expect(continuar().textContent).toContain('Comprobando…');
    expect(continuar().getAttribute('aria-busy')).toBe('true');
    resolver(resumenCheckin());
    await asentar();
  });

  it('404: «El código o el documento no coinciden con una reserva» como error', async () => {
    buscar.mockRejectedValue(
      error(404, 'RESERVA_NO_COINCIDE', 'El código o el documento no coinciden con una reserva'),
    );
    await escribir('R000123', '1088000009');
    continuar().click();
    await asentar();
    const aviso = el().querySelector('app-aviso.aviso--error')!;
    expect(aviso.textContent).toContain('El código o el documento no coinciden con una reserva');
    expect(aviso.getAttribute('role')).toBe('alert');
    // Lo escrito se conserva.
    expect(campo('check-in-codigo').value).toBe('R000123');
  });

  it('409: «Esta reserva aún no está pagada» como aviso', async () => {
    buscar.mockRejectedValue(error(409, 'RESERVA_SIN_PAGAR', 'Esta reserva aún no está pagada'));
    await escribir('R000123', '1088000002');
    continuar().click();
    await asentar();
    const aviso = el().querySelector('app-aviso.aviso--aviso')!;
    expect(aviso.textContent).toContain('Esta reserva aún no está pagada');
  });

  it('429: «Demasiados intentos.» con el texto del servidor', async () => {
    buscar.mockRejectedValue(
      error(
        429,
        'DEMASIADAS_SOLICITUDES',
        'Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.',
      ),
    );
    await escribir('R000123', '1088000002');
    continuar().click();
    await asentar();
    const aviso = el().querySelector('app-aviso.aviso--error')!;
    expect(aviso.textContent).toContain('Demasiados intentos.');
    expect(aviso.textContent).toContain(
      'Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.',
    );
  });

  it('sin conexión muestra el mensaje de red y deja reintentar', async () => {
    buscar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await escribir('R000123', '1088000002');
    continuar().click();
    await asentar();
    expect(texto()).toContain('No hay conexión con el servidor.');
    expect(continuar().disabled).toBe(false);
  });

  it('el formulario no tiene «Volver»', () => {
    expect(el().querySelector('.miga')).toBeNull();
  });

  async function abrirFlujo(): Promise<void> {
    buscar.mockResolvedValue(resumenCheckin());
    await escribir('R000123', '1088000002');
    continuar().click();
    await asentar();
  }

  const volver = () => el().querySelector<HTMLButtonElement>('button.miga')!;

  it('en el paso 1, «Volver» lleva al formulario vacío con el foco en el código', async () => {
    await abrirFlujo();
    expect(volver().textContent).toContain('Volver');
    expect(texto()).not.toContain('Buscar otra reserva');
    volver().click();
    await asentar();
    expect(el().querySelector('app-flujo-check-in')).toBeNull();
    expect(campo('check-in-codigo').value).toBe('');
    expect(campo('check-in-documento').value).toBe('');
    expect(document.activeElement).toBe(campo('check-in-codigo'));
  });

  it('en el paso 2, «Volver» regresa al paso 1 sin buscar otra vez', async () => {
    await abrirFlujo();
    const estado = fixture.debugElement.injector.get(EstadoCheckin);
    estado.alIniciar({ token: 't2', viajeros: [viajeroCheckin({ silla: '14C' })] }, ['t1']);
    await asentar();
    expect(el().querySelector('app-paso-sillas')).not.toBeNull();
    volver().click();
    await asentar();
    expect(estado.paso()).toBe(1);
    expect(el().querySelector('app-paso-viajeros')).not.toBeNull();
    expect(el().querySelector('app-flujo-check-in')).not.toBeNull();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(el().querySelector('h1'));
  });

  it('en la confirmación y en un estado sin pasos, «Volver» lleva al formulario vacío', async () => {
    await abrirFlujo();
    const estado = fixture.debugElement.injector.get(EstadoCheckin);
    estado.alConfirmar({ token: 't3', viajeros: [viajeroCheckin({ estado: 'HECHO' })] });
    await asentar();
    volver().click();
    await asentar();
    expect(el().querySelector('app-flujo-check-in')).toBeNull();

    buscar.mockResolvedValue(resumenCheckin({ estado: 'NO_HABILITADO', viajeros: [] }));
    await escribir('R000123', '1088000002');
    continuar().click();
    await asentar();
    expect(texto()).toContain('El check-in aún no está habilitado.');
    volver().click();
    await asentar();
    expect(campo('check-in-codigo').value).toBe('');
  });
});
