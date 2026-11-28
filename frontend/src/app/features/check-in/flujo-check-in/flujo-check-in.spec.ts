import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { EstadoResumenCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { avisoDeEstado, FlujoCheckin } from './flujo-check-in';

describe('FlujoCheckin (HU23-V3, V8, V9, V6, V7)', () => {
  let estado: EstadoCheckin;
  let fixture: ReturnType<typeof TestBed.createComponent<FlujoCheckin>>;
  const buscarOtra = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function montar(parcial: Parameters<typeof resumenCheckin>[0] = {}): Promise<void> {
    estado.abrir(resumenCheckin(parcial));
    fixture = TestBed.createComponent(FlujoCheckin);
    fixture.componentInstance.buscarOtra.subscribe(buscarOtra);
    await asentar();
  }

  beforeEach(() => {
    buscarOtra.mockReset();
    TestBed.configureTestingModule({
      providers: [EstadoCheckin, { provide: CheckInApiService, useValue: {} }],
    });
    estado = TestBed.inject(EstadoCheckin);
  });

  it('paso 1: «Paso 1 de 2 · Iniciar check-in», un solo h1, el resumen del vuelo y el código de reserva', async () => {
    await montar();
    expect(texto()).toContain('Paso 1 de 2 · Iniciar check-in');
    expect(el().querySelectorAll('h1')).toHaveLength(1);
    expect(el().querySelector('h1')?.textContent).toContain('Check-in online');
    expect(texto()).toContain('Marca a los viajeros que harán el check-in.');
    expect(texto()).toContain('Vuelo 1032');
    expect(texto()).toContain('Nacional');
    expect(texto()).toContain('Pereira → Bogotá');
    expect(texto()).toContain('Salida · 29/11/2026');
    expect(texto()).toContain('10:30 · Pereira, UTC-5');
    expect(texto()).toContain('Código de reserva');
    expect(texto()).toContain('R000123');
    expect(el().querySelectorAll('.avance__segmento--hecho')).toHaveLength(1);
    // El foco inicial va al título.
    expect(document.activeElement).toBe(el().querySelector('h1'));
  });

  it('paso 2: dos segmentos hechos y «Revisa las sillas asignadas y confirma.»', async () => {
    await montar();
    estado.alIniciar({ token: 't2', viajeros: [viajeroCheckin({ silla: '14C' })] }, ['t1']);
    await asentar();
    expect(texto()).toContain('Paso 2 de 2 · Confirmar check-in');
    expect(texto()).toContain('Revisa las sillas asignadas y confirma.');
    expect(el().querySelectorAll('.avance__segmento--hecho')).toHaveLength(2);
    expect(el().querySelector('app-paso-sillas')).not.toBeNull();
  });

  it('paso 3: «Check-in confirmado» como título', async () => {
    await montar();
    estado.alIniciar({ token: 't2', viajeros: [viajeroCheckin({ silla: '14C' })] }, ['t1']);
    estado.alConfirmar({
      token: 't3',
      viajeros: [viajeroCheckin({ estado: 'HECHO', silla: '14C' })],
    });
    await asentar();
    expect(el().querySelector('h1')?.textContent).toContain('Check-in confirmado');
    expect(texto()).toContain('Descarga tu pasabordo para cada viajero.');
    expect(el().querySelector('app-check-in-confirmado')).not.toBeNull();
  });

  it('el error del paso se muestra arriba, sobre el resumen del vuelo', async () => {
    await montar();
    estado.avisoPaso.set({
      tipo: 'error',
      texto: 'Los datos de Laura Gómez Ríos no coinciden con los de la reserva',
    });
    await asentar();
    const aviso = el().querySelector('app-aviso.aviso--error')!;
    expect(aviso.textContent).toContain('Los datos de Laura Gómez Ríos no coinciden');
    expect(aviso.compareDocumentPosition(el().querySelector('app-resumen-vuelo-checkin')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it.each([
    [
      'NO_HABILITADO',
      'El check-in aún no está habilitado.',
      'Podrás hacer el check-in desde el 28/11/2026 a las 10:30 (hora de Pereira, UTC-5).',
    ],
    [
      'CERRADO',
      'El check-in ya cerró.',
      'El check-in de este vuelo cerró el 29/11/2026 a las 09:30 (hora de Pereira, UTC-5).',
    ],
    [
      'COMPRA_CANCELADA',
      'La compra fue cancelada.',
      'Esta compra fue cancelada, así que no se puede hacer el check-in.',
    ],
    [
      'VUELO_CANCELADO',
      'El vuelo fue cancelado.',
      'El vuelo 1032 fue cancelado, así que no hay check-in.',
    ],
  ] as const)(
    '%s: aviso con su título y texto, sin pasos, sin viajeros y con «Buscar otra reserva»',
    async (estadoResumen, titulo, detalle) => {
      await montar({ estado: estadoResumen as EstadoResumenCheckin, viajeros: [] });
      expect(texto()).toContain(titulo);
      expect(texto()).toContain(detalle);
      expect(el().querySelector('.avance')).toBeNull();
      expect(el().querySelector('app-paso-viajeros')).toBeNull();
      expect(el().querySelector('app-resumen-vuelo-checkin')).not.toBeNull();
      const otra = Array.from(el().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Buscar otra reserva'),
      )!;
      otra.click();
      expect(buscarOtra).toHaveBeenCalledTimes(1);
    },
  );

  it('cada caso usa su icono y su tipo de aviso (HU23-V8, V9)', () => {
    const r = (e: EstadoResumenCheckin) => avisoDeEstado(resumenCheckin({ estado: e }));
    expect(r('NO_HABILITADO')).toMatchObject({ tipo: 'informacion', icono: 'schedule' });
    expect(r('CERRADO')).toMatchObject({ tipo: 'aviso', icono: 'event_busy' });
    expect(r('COMPRA_CANCELADA')).toMatchObject({ tipo: 'error', icono: 'block' });
    expect(r('VUELO_CANCELADO')).toMatchObject({ tipo: 'error', icono: 'block' });
    expect(r('DISPONIBLE')).toBeNull();
  });

  it('COMPLETO: lista los viajeros con su descarga y ningún botón de iniciar', async () => {
    await montar({
      estado: 'COMPLETO',
      viajeros: [viajeroCheckin({ estado: 'HECHO', silla: '14C' })],
    });
    expect(texto()).toContain('Todos los viajeros ya hicieron el check-in.');
    expect(texto()).toContain('Check-in hecho');
    expect(texto()).toContain('Descargar pasabordo');
    expect(texto()).not.toContain('Iniciar check-in');
    expect(el().querySelector('.avance')).toBeNull();
  });

  it('en el identificado no hay «Buscar otra reserva»', async () => {
    await montar({ modalidad: 'IDENTIFICADO' });
    expect(texto()).not.toContain('Buscar otra reserva');
  });
});
