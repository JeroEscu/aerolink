import { TestBed } from '@angular/core/testing';
import { TipoVuelo } from '../../core/modelos/vuelo';
import { InsigniaTipoVuelo } from './insignia-tipo-vuelo';

describe('InsigniaTipoVuelo', () => {
  it.each([
    ['NACIONAL', 'Nacional'],
    ['INTERNACIONAL', 'Internacional'],
  ] as [TipoVuelo, string][])('%s muestra «%s» con icono de avión', (tipo, texto) => {
    const fixture = TestBed.createComponent(InsigniaTipoVuelo);
    fixture.componentRef.setInput('tipo', tipo);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(texto);
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe('flight');
  });
});
