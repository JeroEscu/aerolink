import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { By } from '@angular/platform-browser';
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

  it('el botón lleva en el estado la URL actual, también tras cambiar parámetros', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'vuelos', children: [] },
          { path: '', children: [] },
        ]),
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/vuelos?origen=c-1&pagina=2');
    const fixture = TestBed.createComponent(AvisoRecomendaciones);
    fixture.detectChanges();
    const enlace = () => fixture.debugElement.query(By.css('a'));
    expect(enlace().injector.get(RouterLink).state).toEqual({
      volverA: '/vuelos?origen=c-1&pagina=2',
    });

    await router.navigateByUrl('/vuelos?origen=c-2');
    fixture.detectChanges();
    expect(enlace().injector.get(RouterLink).state).toEqual({ volverA: '/vuelos?origen=c-2' });

    await router.navigateByUrl('/');
    fixture.detectChanges();
    expect(enlace().injector.get(RouterLink).state).toEqual({ volverA: '/' });
  });
});
