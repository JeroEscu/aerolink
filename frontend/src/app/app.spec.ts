import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';

@Component({ template: '<p>Pantalla</p>' })
class Pantalla {}

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: '', component: Pantalla },
          { path: 'acceso', component: Pantalla, data: { sinBarra: true } },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('muestra el logotipo de Aerolink y el área principal', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('img[alt="Aerolink"]')).toBeTruthy();
    expect(compiled.querySelector('main')).toBeTruthy();
  });

  it('muestra la barra superior en las rutas normales', async () => {
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-barra-superior')).toBeTruthy();
  });

  it('oculta la barra superior en las rutas con sinBarra y la vuelve a mostrar al salir', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const el = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/acceso');
    await fixture.whenStable();
    expect(el.querySelector('app-barra-superior')).toBeNull();

    await router.navigateByUrl('/');
    await fixture.whenStable();
    expect(el.querySelector('app-barra-superior')).toBeTruthy();
  });
});
