import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Aviso, TipoAviso } from './aviso';

@Component({
  imports: [Aviso],
  template: `<app-aviso [tipo]="tipo" [icono]="icono">Texto del aviso</app-aviso>`,
})
class Anfitrion {
  tipo: TipoAviso = 'informacion';
  icono: string | null = null;
}

describe('Aviso', () => {
  it.each([
    ['informacion', 'info', 'status'],
    ['error', 'error', 'alert'],
    ['exito', 'check_circle', 'status'],
    ['aviso', 'warning', 'status'],
  ] as const)('%s: icono «%s» y rol «%s», con el texto proyectado', async (tipo, icono, rol) => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.tipo = tipo;
    await fixture.whenStable();
    const aviso = (fixture.nativeElement as HTMLElement).querySelector('app-aviso') as HTMLElement;
    expect(aviso.getAttribute('role')).toBe(rol);
    expect(aviso.classList.contains(`aviso--${tipo}`)).toBe(true);
    expect(aviso.querySelector('mat-icon')?.textContent?.trim()).toBe(icono);
    expect(aviso.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(aviso.textContent).toContain('Texto del aviso');
  });

  it('con un icono propio lo usa en lugar del del tipo', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.tipo = 'aviso';
    fixture.componentInstance.icono = 'event_busy';
    await fixture.whenStable();
    const aviso = (fixture.nativeElement as HTMLElement).querySelector('app-aviso') as HTMLElement;
    expect(aviso.querySelector('mat-icon')?.textContent?.trim()).toBe('event_busy');
  });
});
