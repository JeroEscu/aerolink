import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { UsuarioActual } from '../../core/modelos/usuario';
import { hoyEnColombia } from '../../core/formularios/validadores';
import { SesionService } from '../../core/sesion/sesion.service';
import { UbicacionesApiService } from '../../core/ubicaciones/ubicaciones-api.service';
import { CompletarRegistro } from './completar-registro';

const ubicacionesFalsas = {
  paises: () =>
    Promise.resolve([
      { codigo: 'CO', nombre: 'Colombia' },
      { codigo: 'ES', nombre: 'España' },
    ]),
  departamentos: () => Promise.resolve([{ codigo: '66', nombre: 'Risaralda' }]),
  municipios: () =>
    Promise.resolve([
      { codigo: '66001', nombre: 'Pereira' },
      { codigo: '66682', nombre: 'Santa Rosa de Cabal' },
    ]),
};

const URL = `${environment.apiUrl}/auth/completar-registro`;

const pendiente: UsuarioActual = {
  id: 'u1',
  usuario: null,
  correo: 'nuevo@aerolink.com',
  tipo: 'ADMINISTRADOR',
  estado: 'PENDIENTE_REGISTRO',
  nombres: null,
  apellidos: null,
  imagenPerfil: null,
};

describe('CompletarRegistro (HU-7)', () => {
  let fixture: ComponentFixture<CompletarRegistro>;
  let http: HttpTestingController;
  let sesion: SesionService;
  let navegar: ReturnType<typeof vi.spyOn>;
  let cargador: HarnessLoader;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el().querySelector<T>(selector);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const formulario = () => (fixture.componentInstance as any).formulario;

  async function escribir(id: string, valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>(`#${id}`) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function elegir(selector: string, opcion: string): Promise<void> {
    const lista = await cargador.getHarness(MatSelectHarness.with({ selector }));
    await lista.clickOptions({ text: opcion });
    await fixture.whenStable();
  }

  /** Rellena todo con datos válidos; el género, la fecha y la casilla se asignan en el formulario. */
  async function rellenar(): Promise<void> {
    await escribir('dni', '1088452310');
    await escribir('nombres', 'Valentina');
    await escribir('apellidos', 'Arias Gómez');
    await escribir('usuario', 'Varias');
    await escribir('contrasena', 'Clave.Nueva9');
    const f = formulario();
    f.controls.datos.controls.fechaNacimiento.setValue(new Date(1998, 3, 12));
    f.controls.datos.controls.genero.setValue('FEMENINO');
    f.controls.confirmar.controls.aceptaTratamientoDatos.setValue(true);
    await fixture.whenStable();
    await elegir('#departamento-nacimiento', 'Risaralda');
    await elegir('#municipio-nacimiento', 'Pereira');
  }

  async function enviar(): Promise<void> {
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
  }

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolver) => setTimeout(resolver, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UbicacionesApiService, useValue: ubicacionesFalsas },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    sesion.usuario.set(pendiente);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(CompletarRegistro);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('HU-7.1: muestra los campos del mockup, el aviso de no editables y un solo campo de contraseña', () => {
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(q('h1')?.textContent).toContain('Completa tu registro');
    for (const etiqueta of [
      'Tipo de documento',
      'Número de documento',
      'Fecha de nacimiento',
      'Nombres',
      'Apellidos',
      'País de nacimiento',
      'Departamento',
      'Municipio',
      'Género',
      'Imagen de perfil (opcional)',
      'Usuario definitivo',
      'Nueva contraseña',
    ]) {
      expect(el().textContent).toContain(etiqueta);
    }
    expect(el().textContent).toContain(
      'El documento, la fecha de nacimiento, el lugar de nacimiento y el usuario no se podrán cambiar después de confirmar el registro.',
    );
    // CC3: el administrador no da dirección de facturación; CC1: el lugar son listas, no texto.
    expect(el().textContent).not.toContain('Dirección de facturación');
    expect(q('#direccion-facturacion')).toBeNull();
    expect(q('#lugar-nacimiento')).toBeNull();
    expect(q('#pais-nacimiento')?.textContent).toContain('Colombia');
    expect(q('app-aviso')?.textContent).not.toContain('correo');
    expect(el().textContent).toContain('Escríbelo sin puntos ni espacios.');
    expect(q('#dni')?.getAttribute('aria-describedby')).toBe('dni-ayuda');
    expect(el().querySelectorAll('input[type="password"]').length).toBe(1);
    expect(q('input[id="correo"]')).toBeNull();
    expect(q('button[type="submit"]')?.textContent).toContain('Activar mi cuenta');
  });

  it('con el formulario vacío no envía y lleva el foco al primer campo con error', async () => {
    await enviar();
    http.expectNone(URL);
    expect(q('mat-error')?.textContent).toContain('obligatorio');
    expect(document.activeElement?.id).toBe('dni');
  });

  it('valida el formato de cada campo en el navegador (sin petición)', async () => {
    await rellenar();
    await escribir('contrasena', 'corta');
    await escribir('usuario', 'ab');
    await escribir('nombres', '1234');
    await enviar();
    http.expectNone(URL);
    expect(q('#contrasena')?.classList.contains('ng-invalid')).toBe(true);
    expect(q('#usuario')?.classList.contains('ng-invalid')).toBe(true);
    expect(q('#nombres')?.classList.contains('ng-invalid')).toBe(true);
  });

  it('la casilla es obligatoria', async () => {
    await rellenar();
    formulario().controls.confirmar.controls.aceptaTratamientoDatos.setValue(false);
    await enviar();
    http.expectNone(URL);
    expect(q('#acepta-error')?.textContent).toContain('Debes aceptar el tratamiento');
  });

  it('HU-7.8: un menor de 18 años ve el aviso bajo la fecha y no se envía', async () => {
    await rellenar();
    const hoy = hoyEnColombia();
    formulario().controls.datos.controls.fechaNacimiento.setValue(
      new Date(hoy.getFullYear() - 18, hoy.getMonth(), hoy.getDate() + 1),
    );
    await enviar();
    http.expectNone(URL);
    const texto = q('#fecha-nacimiento')?.closest('mat-form-field')?.textContent ?? '';
    expect(texto).toContain('Debes ser mayor de edad (18 años o más)');
  });

  it('HU-7.8: con 18 años cumplidos hoy sí se envía', async () => {
    await rellenar();
    const hoy = hoyEnColombia();
    formulario().controls.datos.controls.fechaNacimiento.setValue(
      new Date(hoy.getFullYear() - 18, hoy.getMonth(), hoy.getDate()),
    );
    await enviar();
    http.expectOne(URL);
  });

  it('HU-7.2: envía el multipart sin correo ni suscripción, actualiza la sesión y va al inicio', async () => {
    await rellenar();
    await enviar();
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    const cuerpo = req.request.body as FormData;
    expect(cuerpo).toBeInstanceOf(FormData);
    expect(cuerpo.get('usuario')).toBe('varias');
    expect(cuerpo.get('dni')).toBe('1088452310');
    expect(cuerpo.get('fechaNacimiento')).toBe('1998-04-12');
    expect(cuerpo.get('contrasena')).toBe('Clave.Nueva9');
    expect(cuerpo.get('aceptaTratamientoDatos')).toBe('true');
    expect(cuerpo.has('correo')).toBe(false);
    expect(cuerpo.has('suscritoNoticias')).toBe(false);
    expect(cuerpo.has('imagen')).toBe(false);
    expect(cuerpo.has('direccionFacturacion')).toBe(false);
    expect(cuerpo.has('lugarNacimiento')).toBe(false);
    expect(cuerpo.get('paisNacimiento')).toBe('CO');
    expect(cuerpo.get('departamentoNacimiento')).toBe('66');
    expect(cuerpo.get('municipioNacimiento')).toBe('66001');

    req.flush({
      usuario: { ...pendiente, estado: 'ACTIVO', usuario: 'varias', nombres: 'Valentina' },
      fotoGuardada: null,
    });
    await asentar();
    expect(sesion.pendiente()).toBe(false);
    expect(navegar).toHaveBeenCalledWith('/panel-administrador');
  });

  it('HU-7.3: con otro país envía solo el país', async () => {
    await rellenar();
    await elegir('#pais-nacimiento', 'España');
    await enviar();
    const cuerpo = http.expectOne(URL).request.body as FormData;
    expect(cuerpo.get('paisNacimiento')).toBe('ES');
    expect(cuerpo.has('departamentoNacimiento')).toBe(false);
    expect(cuerpo.has('municipioNacimiento')).toBe(false);
    expect(cuerpo.has('direccionFacturacion')).toBe(false);
  });

  it('con Colombia sin municipio no envía y lo pide', async () => {
    await rellenar();
    formulario().controls.datos.controls.municipioNacimiento.setValue('');
    await enviar();
    http.expectNone(URL);
    expect(el().textContent).toContain('Elige el municipio.');
  });

  it('un error del servidor en el lugar sale bajo su campo y no navega', async () => {
    await rellenar();
    await enviar();
    http.expectOne(URL).flush(
      {
        codigo: 'VALIDACION',
        mensaje: 'Revisa los datos.',
        errores: [
          { campo: 'municipioNacimiento', mensaje: 'Elige un municipio del departamento elegido.' },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await asentar();
    expect(q('#municipio-nacimiento')?.closest('.campo')?.textContent).toContain(
      'Elige un municipio del departamento elegido.',
    );
    expect(navegar).not.toHaveBeenCalled();
  });

  it('HU-7.4: el 400 por contraseña igual a la temporal sale bajo el campo y no navega', async () => {
    await rellenar();
    await enviar();
    http.expectOne(URL).flush(
      {
        codigo: 'VALIDACION',
        mensaje: 'Revisa los datos.',
        errores: [
          {
            campo: 'contrasena',
            mensaje: 'La contraseña nueva debe ser distinta de la temporal.',
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await asentar();
    expect(el().textContent).toContain('La contraseña nueva debe ser distinta de la temporal.');
    expect(document.activeElement?.id).toBe('contrasena');
    expect(navegar).not.toHaveBeenCalled();
    expect(sesion.pendiente()).toBe(true);
  });

  it('HU-7.3: un 409 muestra cada error en su campo y enfoca el primero', async () => {
    await rellenar();
    await enviar();
    http.expectOne(URL).flush(
      {
        codigo: 'DATO_REPETIDO',
        mensaje: 'Hay datos repetidos.',
        errores: [
          { campo: 'dni', mensaje: 'Ya existe un administrador registrado con ese documento.' },
          { campo: 'usuario', mensaje: 'Ese usuario ya está en uso.' },
        ],
      },
      { status: 409, statusText: 'Conflict' },
    );
    await asentar();
    expect(el().textContent).toContain('Ya existe un administrador registrado con ese documento.');
    expect(el().textContent).toContain('Ese usuario ya está en uso.');
    expect(document.activeElement?.id).toBe('dni');
    expect(navegar).not.toHaveBeenCalled();
  });

  it('HU-7.6: una imagen rechazada por el servidor se muestra bajo el selector', async () => {
    await rellenar();
    await enviar();
    http
      .expectOne(URL)
      .flush(
        { codigo: 'ARCHIVO_INVALIDO', mensaje: 'La imagen debe ser JPG, PNG o WebP.' },
        { status: 400, statusText: 'Bad Request' },
      );
    await asentar();
    expect(q('app-selector-imagen')?.textContent).toContain('La imagen debe ser JPG, PNG o WebP.');
  });

  it('un error sin campo (sin conexión) se muestra como aviso y conserva el formulario', async () => {
    await rellenar();
    await enviar();
    http.expectOne(URL).error(new ProgressEvent('error'));
    await asentar();
    expect(q('app-aviso.aviso--error')?.textContent).toContain('No hay conexión con el servidor.');
    expect(q<HTMLInputElement>('#nombres')?.value).toBe('Valentina');
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });

  it('mientras envía, el botón se deshabilita y muestra el spinner', async () => {
    await rellenar();
    await enviar();
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(q('button[type="submit"] mat-spinner')).toBeTruthy();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' });
    await asentar();
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });
});
