import { TestBed } from '@angular/core/testing';
import { AvisoMenor, MENSAJE_MENOR_BILLETERA } from './aviso-menor';

describe('AvisoMenor', () => {
  it('muestra el aviso de Información con el texto del 403', async () => {
    const fixture = TestBed.createComponent(AvisoMenor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-aviso.aviso--informacion')).not.toBeNull();
    expect(el.textContent).toContain(MENSAJE_MENOR_BILLETERA);
  });
});
