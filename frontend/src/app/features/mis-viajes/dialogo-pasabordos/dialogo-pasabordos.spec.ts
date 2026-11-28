import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { compraLista } from '../../../core/reservas/reservas-prueba';
import { DialogoPasabordos } from './dialogo-pasabordos';

describe('DialogoPasabordos (HU23-V13)', () => {
  const descargarPasabordoComprador = vi.fn();
  let dialogo: MatDialog;

  const contenedor = () => document.querySelector('.cdk-overlay-container')!;
  const texto = () => (contenedor().textContent ?? '').replace(/\s+/g, ' ');
  const botones = () =>
    Array.from(contenedor().querySelectorAll<HTMLButtonElement>('app-boton-pasabordo button'));

  const compra = compraLista({
    id: 'c1',
    codigo: 'R000118',
    checkin: {
      estado: 'COMPLETO',
      apertura: null,
      conCheckin: true,
      pasabordos: [
        { idTiquete: 't1', nombre: 'Camila Restrepo Gil', silla: '9A' },
        { idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '9B' },
      ],
    },
  });

  beforeEach(async () => {
    descargarPasabordoComprador.mockReset();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: CheckInApiService, useValue: { descargarPasabordoComprador } }],
    });
    dialogo = TestBed.inject(MatDialog);
    dialogo.open(DialogoPasabordos, { data: compra });
    await vi.waitFor(() => expect(botones()).toHaveLength(2));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    dialogo.closeAll();
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });

  it('titula con el código de la compra y resume el vuelo', () => {
    expect(texto()).toContain('Pasabordos de la compra R000118');
    expect(texto()).toContain(
      'Vuelo 1055 · Medellín → Bogotá · 26/11/2026 · 06:40. Descarga uno por viajero.',
    );
  });

  it('un «Descargar pasabordo» por viajero, con su silla y nombre accesible', () => {
    expect(botones().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Descargar pasabordo de Camila Restrepo Gil',
      'Descargar pasabordo de Laura Gómez Ríos',
    ]);
    expect(texto()).toContain('9A');
    expect(texto()).toContain('9B');
  });

  it('descarga con la sesión del comprador y nombra el archivo con la reserva y la silla', async () => {
    descargarPasabordoComprador.mockResolvedValue(new Blob(['%PDF']));
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    botones()[1].click();
    await vi.waitFor(() => expect(clic).toHaveBeenCalled());
    expect(descargarPasabordoComprador).toHaveBeenCalledWith('c1', 't2');
    expect((clic.mock.contexts[0] as HTMLAnchorElement).download).toBe('pasabordo-R000118-9B.pdf');
  });

  it('«Cerrar» cierra el diálogo', async () => {
    const cerrar = Array.from(
      contenedor().querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'),
    ).find((b) => b.textContent?.includes('Cerrar'))!;
    cerrar.click();
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });
});
