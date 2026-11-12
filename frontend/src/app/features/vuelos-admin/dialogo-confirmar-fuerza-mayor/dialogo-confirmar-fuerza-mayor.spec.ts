import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import {
  DatosDialogoConfirmarFuerzaMayor,
  DialogoConfirmarFuerzaMayor,
} from './dialogo-confirmar-fuerza-mayor';

const datos: DatosDialogoConfirmarFuerzaMayor = {
  vuelo: {
    codigo: 1005,
    origen: 'Bogotá',
    destino: 'Medellín',
    tipo: 'NACIONAL',
    salida: { instante: 'x', fecha: '31/10/2026', hora: '14:20', ciudad: 'Bogotá', zona: 'UTC-5' },
    estado: 'PROGRAMADO',
    version: 2,
  },
  resumen: {
    total: 175,
    resueltos: 175,
    pendientes: 0,
    reservasPorCorregir: [],
    reprogramados: 150,
    reubicados: 19,
    reintegrados: 6,
    totalReintegrado: '2337000',
    cuposUsados: [],
    reservasNuevas: 12,
  },
  tiquetes: 175,
  reservasSinPagar: 6,
  motivo: 'Cierre del aeropuerto de Bogotá por condiciones meteorológicas adversas.',
};

describe('DialogoConfirmarFuerzaMayor (HU12-V6)', () => {
  const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ');

  function crear(d: DatosDialogoConfirmarFuerzaMayor = datos) {
    TestBed.configureTestingModule({ providers: [{ provide: MAT_DIALOG_DATA, useValue: d }] });
    const fixture = TestBed.createComponent(DialogoConfirmarFuerzaMayor);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('repite el resumen, el motivo y avisa que no se puede deshacer', () => {
    const el = crear();
    expect(el.querySelector('h2')?.textContent).toContain('¿Confirmar la cancelación del vuelo 1005?');
    expect(texto(el)).toContain('Bogotá → Medellín');
    expect(texto(el)).toContain('31/10/2026 · 14:20 · Bogotá, UTC-5 · Código 1005');
    expect(texto(el)).toContain('Esto no se puede deshacer.');
    expect(texto(el)).toContain(
      '175 tiquetes pagados: 150 reprogramados, 19 reubicados y 6 reintegrados ($ 2.337.000 a la tarjeta con que se pagó).',
    );
    expect(texto(el)).toContain('6 reservas sin pagar se cancelan solas y se avisa a quien las hizo.');
    expect(texto(el)).toContain('Se publica la noticia de cancelación');
    expect(texto(el)).toContain(datos.motivo);
  });

  it('omite lo que no aplica: solo reservas sin pagar', () => {
    const el = crear({
      ...datos,
      tiquetes: 0,
      reservasSinPagar: 1,
      resumen: { ...datos.resumen, reprogramados: 0, reubicados: 0, reintegrados: 0, totalReintegrado: '0' },
    });
    expect(texto(el)).not.toContain('tiquetes pagados');
    expect(texto(el)).toContain('1 reserva sin pagar se cancelan solas');
  });

  it('un solo tipo de solución se escribe sin enumerar los demás', () => {
    const el = crear({
      ...datos,
      tiquetes: 1,
      resumen: { ...datos.resumen, reprogramados: 0, reubicados: 1, reintegrados: 0, totalReintegrado: '0' },
    });
    expect(texto(el)).toContain('1 tiquete pagado: 1 reubicados.');
    expect(texto(el)).not.toContain('tarjeta con que se pagó');
  });

  describe('al cerrar', () => {
    async function abrir() {
      const ref = TestBed.inject(MatDialog).open<DialogoConfirmarFuerzaMayor, unknown, boolean>(
        DialogoConfirmarFuerzaMayor,
        { data: datos, disableClose: true },
      );
      const cerrado = vi.fn();
      ref.afterClosed().subscribe(cerrado);
      await new Promise((r) => setTimeout(r, 50));
      const boton = (t: string) =>
        Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button')).find(
          (b) => b.textContent?.includes(t),
        );
      return { boton, cerrado };
    }

    it('«Sí, cancelar el vuelo» devuelve true', async () => {
      const { boton, cerrado } = await abrir();
      boton('Sí, cancelar el vuelo')?.click();
      await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
      expect(cerrado).toHaveBeenCalledWith(true);
    });

    it('«Volver a revisar» devuelve false', async () => {
      const { boton, cerrado } = await abrir();
      boton('Volver a revisar')?.click();
      await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
      expect(cerrado).toHaveBeenCalledWith(false);
    });

    it('Esc no lo cierra (acción sin vuelta atrás)', async () => {
      const { cerrado } = await abrir();
      document
        .querySelector('mat-dialog-container')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      await new Promise((r) => setTimeout(r, 100));
      expect(cerrado).not.toHaveBeenCalled();
    });
  });
});
