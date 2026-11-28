import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { CheckInConfirmado } from './check-in-confirmado';

describe('CheckInConfirmado (HU23-V7)', () => {
  const descargarPasabordo = vi.fn();
  let estado: EstadoCheckin;
  let fixture: ReturnType<typeof TestBed.createComponent<CheckInConfirmado>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function montar(modalidad: 'RAPIDO' | 'IDENTIFICADO' = 'RAPIDO'): Promise<void> {
    estado.abrir(resumenCheckin({ modalidad }));
    estado.alConfirmar({
      token: 'token-3',
      viajeros: [
        viajeroCheckin({ idTiquete: 't1', estado: 'HECHO', silla: '14C' }),
        viajeroCheckin({
          idTiquete: 't2',
          nombre: 'Laura Gómez Ríos',
          estado: 'HECHO',
          silla: '22A',
        }),
        viajeroCheckin({ idTiquete: 't3', nombre: 'Mateo Gómez', estado: 'ELEGIBLE', silla: null }),
      ],
    });
    fixture = TestBed.createComponent(CheckInConfirmado);
    await asentar();
  }

  beforeEach(() => {
    descargarPasabordo.mockReset();
    TestBed.configureTestingModule({
      providers: [EstadoCheckin, { provide: CheckInApiService, useValue: { descargarPasabordo } }],
    });
    estado = TestBed.inject(EstadoCheckin);
  });

  afterEach(() => vi.restoreAllMocks());

  it('avisa que cada pasabordo salió al correo y lista a los viajeros con su silla y «Descargar pasabordo»', async () => {
    await montar();
    expect(texto()).toContain('Check-in confirmado.');
    expect(texto()).toContain('Enviamos cada pasabordo al correo indicado para cada viajero.');
    expect(texto()).toContain('Camila Restrepo Gil');
    expect(texto()).toContain('Laura Gómez Ríos');
    expect(texto()).not.toContain('Mateo Gómez');
    expect(el().querySelectorAll('app-insignia-checkin')).toHaveLength(2);
    expect(texto()).toContain('14C');
    expect(texto()).toContain('22A');
    expect(el().querySelectorAll('app-boton-pasabordo')).toHaveLength(2);
  });

  it('en el rápido dice que el pasabordo se recupera del correo; en el identificado, no', async () => {
    await montar('RAPIDO');
    expect(texto()).toContain('Si lo necesitas después, recupera tu pasabordo desde ese correo.');
    fixture.destroy();
    await montar('IDENTIFICADO');
    expect(texto()).not.toContain('recupera tu pasabordo desde ese correo');
  });

  it('descarga el PDF de cada viajero con el token vigente y un nombre «pasabordo-R000123-22A.pdf»', async () => {
    descargarPasabordo.mockResolvedValue(new Blob(['%PDF']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await montar();
    const botones = Array.from(el().querySelectorAll<HTMLButtonElement>('button'));
    botones[1].click();
    await asentar();
    expect(descargarPasabordo).toHaveBeenCalledWith('token-3', 't2');
    expect((clic.mock.contexts[0] as HTMLAnchorElement).download).toBe('pasabordo-R000123-22A.pdf');
  });

  it('si la descarga falla, lo dice junto al botón y se puede reintentar', async () => {
    descargarPasabordo.mockRejectedValue(new Error('x'));
    await montar();
    el().querySelector<HTMLButtonElement>('button')!.click();
    await asentar();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'Ocurrió un error inesperado. Inténtalo de nuevo.',
    );
    expect(el().querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
  });
});
