import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { TarjetaContrasena } from './tarjeta-contrasena';

describe('TarjetaContrasena', () => {
  let fixture: ComponentFixture<TarjetaContrasena>;
  let http: HttpTestingController;
  let snack: ReturnType<typeof vi.spyOn>;

  const anfitrion = () => fixture.nativeElement as HTMLElement;
  const boton = () => anfitrion().querySelector('button') as HTMLButtonElement;
  const enOverlay = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
  }

  async function escribir(id: string, valor: string): Promise<void> {
    const entrada = enOverlay<HTMLInputElement>(`#${id}`) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    snack = vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue(undefined as never);
    fixture = TestBed.createComponent(TarjetaContrasena);
    document.body.appendChild(anfitrion());
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    anfitrion().remove();
    document.querySelectorAll('mat-dialog-container').forEach((d) => d.remove());
  });

  it('muestra el título «Contraseña» y el botón', () => {
    expect(anfitrion().querySelector('h2')?.textContent).toContain('Contraseña');
    expect(boton().textContent).toContain('Cambiar contraseña');
  });

  it('el botón abre el diálogo', async () => {
    boton().focus();
    boton().click();
    await asentar();
    expect(enOverlay('mat-dialog-container')).toBeTruthy();
    expect(enOverlay('#contrasena-actual')).toBeTruthy();
  });

  it('al cambiar la contraseña se cierra, aparece el snack y el foco vuelve al botón', async () => {
    boton().focus();
    boton().click();
    await asentar();
    await escribir('contrasena-actual', 'Actual1234!');
    await escribir('contrasena-nueva', 'Nueva1234!');
    await escribir('contrasena-confirmacion', 'Nueva1234!');
    enOverlay<HTMLFormElement>('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    http.expectOne(`${environment.apiUrl}/auth/cambiar-contrasena`).flush({ mensaje: 'ok' });
    await asentar();
    await new Promise((r) => setTimeout(r, 300));
    await asentar();
    expect(snack).toHaveBeenCalledWith('Tu contraseña se actualizó.', 'Entendido', {
      duration: 6000,
    });
    expect(enOverlay('mat-dialog-container')).toBeNull();
    expect(document.activeElement).toBe(boton());
  });

  it('cancelar no muestra el snack', async () => {
    boton().click();
    await asentar();
    const cancelar = Array.from(
      document.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'),
    ).find((b) => b.textContent?.includes('Cancelar'));
    cancelar?.click();
    await asentar();
    await new Promise((r) => setTimeout(r, 300));
    expect(snack).not.toHaveBeenCalled();
  });
});
