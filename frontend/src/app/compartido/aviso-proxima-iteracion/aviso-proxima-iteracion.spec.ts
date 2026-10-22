import { TestBed } from '@angular/core/testing';
import { AvisoProximaIteracion } from './aviso-proxima-iteracion';

describe('AvisoProximaIteracion', () => {
  it('muestra el texto recibido como nota', async () => {
    const fixture = TestBed.createComponent(AvisoProximaIteracion);
    fixture.componentRef.setInput('texto', 'Llega en la siguiente iteración.');
    await fixture.whenStable();
    const nota = (fixture.nativeElement as HTMLElement).querySelector('[role="note"]');
    expect(nota?.textContent).toContain('Llega en la siguiente iteración.');
  });
});
