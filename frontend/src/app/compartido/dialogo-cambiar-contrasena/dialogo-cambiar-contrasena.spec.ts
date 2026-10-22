import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { DialogoCambiarContrasena } from './dialogo-cambiar-contrasena';

const URL = `${environment.apiUrl}/auth/cambiar-contrasena`;
const VALIDA = 'Nueva1234!';

describe('DialogoCambiarContrasena (HU-4.7)', () => {
  let fixture: ComponentFixture<DialogoCambiarContrasena>;
  let http: HttpTestingController;
  let cerrar: ReturnType<typeof vi.fn>;
  let referencia: { close: ReturnType<typeof vi.fn>; disableClose: boolean };

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);

  async function escribir(id: string, valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>(`#${id}`) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
  }

  async function llenar(actual = 'Actual1234!', nueva = VALIDA, repite = VALIDA): Promise<void> {
    await escribir('contrasena-actual', actual);
    await escribir('contrasena-nueva', nueva);
    await escribir('contrasena-confirmacion', repite);
  }

  async function enviar(): Promise<void> {
    q<HTMLFormElement>('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    cerrar = vi.fn();
    referencia = { close: cerrar, disableClose: false };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: referencia },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DialogoCambiarContrasena);
    document.body.appendChild(el());
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    el().remove();
  });

  it('tiene los tres campos, las reglas y los botones', () => {
    expect(q('label[for="contrasena-actual"]')?.textContent).toContain('Contraseña actual');
    expect(q('label[for="contrasena-nueva"]')?.textContent).toContain('Contraseña nueva');
    expect(q('label[for="contrasena-confirmacion"]')?.textContent).toContain(
      'Repite la contraseña nueva',
    );
    expect(q('app-reglas-contrasena')).toBeTruthy();
    expect(el().textContent).toContain('Cancelar');
    expect(q('button[type="submit"]')?.textContent).toContain('Cambiar contraseña');
  });

  it('las reglas de la contraseña nueva se ven en vivo', async () => {
    await escribir('contrasena-nueva', 'Abc');
    expect(q('app-reglas-contrasena')?.textContent).toContain('Mayúscula');
    expect(q('app-reglas-contrasena')?.textContent).toContain('8 a 64 caracteres');
  });

  it('con los campos vacíos muestra los errores y no envía', async () => {
    await enviar();
    await asentar();
    expect(el().textContent).toContain('Este campo es obligatorio.');
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('muestra «Las contraseñas no coinciden.» y no envía', async () => {
    await llenar('Actual1234!', VALIDA, 'Otra1234!');
    await enviar();
    await asentar();
    expect(el().textContent).toContain('Las contraseñas no coinciden.');
  });

  it('revalida la coincidencia al cambiar la contraseña nueva', async () => {
    await llenar('Actual1234!', VALIDA, 'Otra1234!');
    await enviar();
    await escribir('contrasena-nueva', 'Otra1234!');
    await asentar();
    expect(el().textContent).not.toContain('Las contraseñas no coinciden.');
  });

  it('éxito: envía los tres campos y cierra con true', async () => {
    await llenar();
    await enviar();
    const peticion = http.expectOne(URL);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({
      contrasenaActual: 'Actual1234!',
      contrasenaNueva: VALIDA,
      confirmacionContrasena: VALIDA,
    });
    peticion.flush({ mensaje: 'Tu contraseña se actualizó.' });
    await asentar();
    expect(cerrar).toHaveBeenCalledWith(true);
  });

  it('con la petición en vuelo no se puede cerrar (disableClose y «Cancelar» inactivo)', async () => {
    await llenar();
    await enviar();
    const peticion = http.expectOne(URL);
    const cancelar = [...el().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Cancelar',
    ) as HTMLButtonElement;
    expect(referencia.disableClose).toBe(true);
    expect(cancelar.disabled).toBe(true);
    peticion.flush({ mensaje: 'Tu contraseña se actualizó.' });
    await asentar();
    expect(referencia.disableClose).toBe(false);
    expect(cerrar).toHaveBeenCalledWith(true);
  });

  it('tras un error del servidor vuelve a poderse cerrar', async () => {
    await llenar();
    await enviar();
    http
      .expectOne(URL)
      .flush({ codigo: 'X', mensaje: 'No se pudo.' }, { status: 500, statusText: 'x' });
    await asentar();
    expect(referencia.disableClose).toBe(false);
    expect(
      (
        [...el().querySelectorAll('button')].find(
          (b) => b.textContent?.trim() === 'Cancelar',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it.each([
    [
      'contrasenaActual',
      'contrasena-actual',
      'La contraseña actual es incorrecta.',
      'CONTRASENA_ACTUAL_INCORRECTA',
    ],
    [
      'contrasenaNueva',
      'contrasena-nueva',
      'La contraseña nueva debe ser distinta de la actual.',
      'VALIDACION',
    ],
    [
      'confirmacionContrasena',
      'contrasena-confirmacion',
      'Las contraseñas no coinciden.',
      'VALIDACION',
    ],
  ])('un 400 en %s va bajo su campo y no cierra el diálogo', async (campo, id, mensaje, codigo) => {
    await llenar();
    await enviar();
    http
      .expectOne(URL)
      .flush(
        { codigo, mensaje, errores: [{ campo, mensaje }] },
        { status: 400, statusText: 'Bad Request' },
      );
    await asentar();
    expect(cerrar).not.toHaveBeenCalled();
    expect(q(`#${id}`)?.closest('app-campo-contrasena')?.textContent).toContain(mensaje);
    expect(document.activeElement).toBe(q(`#${id}`));
  });

  it('el error del servidor desaparece al corregir el valor', async () => {
    await llenar();
    await enviar();
    http.expectOne(URL).flush(
      {
        codigo: 'CONTRASENA_ACTUAL_INCORRECTA',
        errores: [{ campo: 'contrasenaActual', mensaje: 'La contraseña actual es incorrecta.' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await asentar();
    await escribir('contrasena-actual', 'Otra1234!');
    expect(el().textContent).not.toContain('La contraseña actual es incorrecta.');
  });

  it('un error sin campo (por ejemplo 429) sale como aviso y conserva el formulario', async () => {
    await llenar();
    await enviar();
    http
      .expectOne(URL)
      .flush(
        { codigo: 'DEMASIADAS_SOLICITUDES', mensaje: 'Demasiados intentos. Espera un momento.' },
        { status: 429, statusText: 'Too Many Requests' },
      );
    await asentar();
    expect(q('app-aviso')?.textContent).toContain('Demasiados intentos.');
    expect(q<HTMLInputElement>('#contrasena-nueva')?.value).toBe(VALIDA);
    expect(cerrar).not.toHaveBeenCalled();
  });
});
