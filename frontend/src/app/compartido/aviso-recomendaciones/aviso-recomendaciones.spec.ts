import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AvisoRecomendaciones } from './aviso-recomendaciones';

describe('AvisoRecomendaciones', () => {
  it('avisa con el texto decidido y el botón lleva a /recomendaciones', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AvisoRecomendaciones);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('¡Tienes recomendaciones nuevas!');
    expect(el.querySelector('app-aviso')?.getAttribute('role')).toBe('status');
    const enlace = el.querySelector('a') as HTMLAnchorElement;
    expect(enlace.getAttribute('href')).toBe('/recomendaciones');
    expect(enlace.textContent).toContain('Ver recomendaciones');
    expect(enlace.classList).toContain('mat-mdc-outlined-button');
  });

  it('variante REVISAR: «Revisa las recomendaciones hechas para ti» y el mismo botón', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AvisoRecomendaciones);
    fixture.componentRef.setInput('variante', 'REVISAR');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('Revisa las recomendaciones hechas para ti');
    expect(el.textContent).not.toContain('¡Tienes recomendaciones nuevas!');
    expect(el.querySelector('app-aviso')?.getAttribute('role')).toBe('status');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/recomendaciones');
  });
});
