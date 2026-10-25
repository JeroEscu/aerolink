import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { Perfil as PerfilDatos } from '../../core/modelos/perfil';
import { SesionService } from '../../core/sesion/sesion.service';
import { documentoParaMostrar, fechaParaMostrar, MENSAJE_PERFIL_GUARDADO, Perfil } from './perfil';

const URL_PERFIL = `${environment.apiUrl}/usuarios/yo/perfil`;

const datos: PerfilDatos = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  dni: '1088452310',
  nombres: 'Camila',
  apellidos: 'Restrepo Gómez',
  fechaNacimiento: '1998-03-14',
  direccionFacturacion: 'Cra. 8 #23-45, Pereira',
  genero: 'FEMENINO',
  generoOtro: null,
  correo: 'camila.restrepo@correo.com',
  usuario: 'camila.restrepo',
  imagenPerfil: null,
  suscritoNoticias: true,
};

describe('Perfil (HU-4.1 a 4.6)', () => {
  let fixture: ComponentFixture<Perfil>;
  let http: HttpTestingController;
  let sesion: SesionService;
  let snack: ReturnType<typeof vi.spyOn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
  }

  async function escribir(id: string, valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>(`#${id}`) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function crear(
    perfil: PerfilDatos = datos,
    tipo: 'CLIENTE' | 'ADMINISTRADOR' = 'CLIENTE',
  ): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    sesion.usuario.set({
      id: 'u1',
      usuario: perfil.usuario,
      correo: perfil.correo,
      tipo,
      estado: 'ACTIVO',
      nombres: perfil.nombres,
      apellidos: perfil.apellidos,
      imagenPerfil: perfil.imagenPerfil,
    });
    snack = vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue(undefined as never);
    fixture = TestBed.createComponent(Perfil);
    document.body.appendChild(el());
    await fixture.whenStable();
    http.expectOne(URL_PERFIL).flush(perfil);
    await asentar();
  }

  function elegirArchivo(archivo: File): void {
    const entrada = q<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(entrada, 'files', { value: [archivo], configurable: true });
    entrada.dispatchEvent(new Event('change'));
  }

  const imagenValida = () => new File(['x'], 'foto.png', { type: 'image/png' });

  async function enviar(): Promise<void> {
    q<HTMLFormElement>('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    URL.createObjectURL = vi.fn(() => 'blob:vista');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    http.verify();
    el().remove();
    localStorage.clear();
  });

  describe('carga', () => {
    it('muestra la barra de progreso mientras carga', async () => {
      TestBed.configureTestingModule({
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(Perfil);
      await fixture.whenStable();
      expect(q('mat-progress-bar')).toBeTruthy();
      http.expectOne(URL_PERFIL).flush(datos);
    });

    it('un error al cargar muestra el aviso y «Reintentar»', async () => {
      TestBed.configureTestingModule({
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(Perfil);
      await fixture.whenStable();
      http
        .expectOne(URL_PERFIL)
        .flush({ mensaje: 'Algo falló.' }, { status: 500, statusText: 'Error' });
      await asentar();
      expect(q('app-aviso')?.textContent).toContain('Algo falló.');
      q<HTMLButtonElement>('.carga-error button')?.click();
      await fixture.whenStable();
      http.expectOne(URL_PERFIL).flush(datos);
      await asentar();
      expect(q<HTMLInputElement>('#nombres')?.value).toBe('Camila');
    });
  });

  describe('datos', () => {
    beforeEach(() => crear());

    it('un solo h1 y los datos cargados', () => {
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(q('h1')?.textContent).toContain('Editar perfil');
      expect(q<HTMLInputElement>('#nombres')?.value).toBe('Camila');
      expect(q<HTMLInputElement>('#apellidos')?.value).toBe('Restrepo Gómez');
      expect(q<HTMLInputElement>('#direccion-facturacion')?.value).toBe('Cra. 8 #23-45, Pereira');
      expect(q('mat-select')?.textContent).toContain('Femenino');
    });

    it('HU-4.1: no muestra país, departamento, municipio ni lugar de nacimiento', () => {
      expect(q('#lugar-nacimiento')).toBeNull();
      expect(q('#pais-nacimiento')).toBeNull();
      expect(q('app-selector-lugar-nacimiento')).toBeNull();
      const etiquetas = Array.from(el().querySelectorAll('label, .campo__etiqueta')).map((e) =>
        e.textContent?.trim(),
      );
      expect(etiquetas.some((t) => /lugar|país|departamento|municipio/i.test(t ?? ''))).toBe(false);
    });

    it('documento, fecha y usuario van en readonly (no disabled) con candado y ayuda', () => {
      const esperado = {
        documento: 'C.C. 1.088.452.310',
        'fecha-nacimiento': '14/03/1998',
        correo: 'camila.restrepo@correo.com',
        usuario: 'camila.restrepo',
      };
      for (const [id, valor] of Object.entries(esperado)) {
        const campo = q<HTMLInputElement>(`#${id}`) as HTMLInputElement;
        expect(campo.value).toBe(valor);
        expect(campo.readOnly).toBe(true);
        expect(campo.disabled).toBe(false);
        expect(campo.getAttribute('aria-describedby')).toBe('bloqueados-ayuda');
        expect(campo.closest('mat-form-field')?.textContent).toContain('lock');
      }
      expect(q('#bloqueados-ayuda')?.textContent).toContain(
        'El documento, la fecha de nacimiento, el lugar de nacimiento, el correo y el usuario no se pueden modificar.',
      );
    });

    it('HU-4.2: el correo está en el bloque de datos fijos y no es un campo editable del formulario', () => {
      const correo = q<HTMLInputElement>('#correo') as HTMLInputElement;
      expect(correo.closest('.bloqueados')).toBeTruthy();
      expect(correo.closest('app-campo-texto')).toBeNull();
      expect(correo.readOnly).toBe(true);
      const formulario = (
        fixture.componentInstance as unknown as { formulario: { controls: object } }
      ).formulario;
      expect(Object.keys(formulario.controls)).not.toContain('correo');
    });

    it('HU-4.6: el cliente ve la dirección de facturación', () => {
      expect(q('#direccion-facturacion')).toBeTruthy();
    });

    it('incluye la tarjeta de contraseña', () => {
      expect(q('app-tarjeta-contrasena')).toBeTruthy();
    });

    it('«¿Cuál?» solo aparece con el género «Otro»', async () => {
      expect(q('#genero-otro')).toBeNull();
      const control = (
        fixture.componentInstance as unknown as {
          formulario: { controls: { genero: { setValue(v: string): void } } };
        }
      ).formulario.controls.genero;
      control.setValue('OTRO');
      await fixture.whenStable();
      expect(q('#genero-otro')).toBeTruthy();
    });

    it('formatos de fecha y documento', () => {
      expect(fechaParaMostrar('2000-01-05')).toBe('05/01/2000');
      expect(documentoParaMostrar('PASAPORTE', 'AB123456')).toBe('Pasaporte AB123456');
      expect(documentoParaMostrar('TARJETA_IDENTIDAD', '10884523101')).toBe('T.I. 10.884.523.101');
    });
  });

  describe('foto', () => {
    beforeEach(() => crear());

    it('una imagen inválida muestra el error y no envía nada', async () => {
      elegirArchivo(new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
      await fixture.whenStable();
      expect(q('[role="alert"]')?.textContent).toContain('La foto debe ser JPG, PNG o WebP.');
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      expect((peticion.request.body as FormData).has('imagen')).toBe(false);
      peticion.flush(datos);
      await asentar();
    });

    it('una imagen de más de 2 MB muestra el error', async () => {
      const grande = new File(['x'], 'grande.png', { type: 'image/png' });
      Object.defineProperty(grande, 'size', { value: 2 * 1024 * 1024 + 1 });
      elegirArchivo(grande);
      await fixture.whenStable();
      expect(q('[role="alert"]')?.textContent).toContain('La foto no puede pesar más de 2 MB.');
    });

    it('la imagen elegida se ve antes de guardar y nada se envía todavía', async () => {
      elegirArchivo(imagenValida());
      await fixture.whenStable();
      expect(q('app-avatar img')?.getAttribute('src')).toBe('blob:vista');
      http.expectNone(URL_PERFIL);
    });

    it('al guardar, la imagen viaja en el FormData y no hay quitarImagen', async () => {
      const archivo = imagenValida();
      elegirArchivo(archivo);
      await fixture.whenStable();
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      const cuerpo = peticion.request.body as FormData;
      expect(cuerpo.get('imagen')).toBe(archivo);
      expect(cuerpo.has('quitarImagen')).toBe(false);
      peticion.flush({ ...datos, imagenPerfil: 'http://x/nueva.png' });
      await asentar();
      expect(q('app-avatar img')?.getAttribute('src')).toBe('http://x/nueva.png');
    });

    it('«Quitar imagen» solo aparece con foto y envía quitarImagen al guardar', async () => {
      http.verify();
      el().remove();
      TestBed.resetTestingModule();
      await crear({ ...datos, imagenPerfil: 'http://x/actual.png' });
      expect(q('app-avatar img')?.getAttribute('src')).toBe('http://x/actual.png');
      const quitar = Array.from(el().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Quitar imagen'),
      ) as HTMLButtonElement;
      quitar.click();
      await fixture.whenStable();
      expect(q('app-avatar img')).toBeNull();
      expect(q('app-avatar .avatar__iniciales')?.textContent).toBe('CR');
      http.expectNone(URL_PERFIL);
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      const cuerpo = peticion.request.body as FormData;
      expect(cuerpo.get('quitarImagen')).toBe('true');
      expect(cuerpo.has('imagen')).toBe(false);
      peticion.flush({ ...datos, imagenPerfil: null });
      await asentar();
    });

    it('«Cambiar imagen» abre el selector de archivos (clic en el input oculto)', () => {
      const entrada = q<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
      const clic = vi.spyOn(entrada, 'click').mockImplementation(() => undefined);
      const cambiar = Array.from(el().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Cambiar imagen'),
      ) as HTMLButtonElement;
      cambiar.click();
      expect(clic).toHaveBeenCalledTimes(1);
    });

    it('al quitar la imagen el foco pasa a «Cambiar imagen» y se anuncia', async () => {
      http.verify();
      el().remove();
      TestBed.resetTestingModule();
      await crear({ ...datos, imagenPerfil: 'http://x/actual.png' });
      const botones = () => Array.from(el().querySelectorAll('button'));
      const quitar = botones().find((b) => b.textContent?.includes('Quitar imagen')) as HTMLElement;
      quitar.focus();
      quitar.click();
      await fixture.whenStable();
      const cambiar = botones().find((b) => b.textContent?.includes('Cambiar imagen'));
      expect(botones().some((b) => b.textContent?.includes('Quitar imagen'))).toBe(false);
      expect(document.activeElement).toBe(cambiar);
      expect(q('[role="status"]')?.textContent).toContain('La foto se quitará al guardar');
    });

    it('sin foto no se ofrece «Quitar imagen»', () => {
      const botones = Array.from(el().querySelectorAll('button')).map((b) => b.textContent);
      expect(botones.some((t) => t?.includes('Quitar imagen'))).toBe(false);
    });
  });

  describe('guardar', () => {
    beforeEach(() => crear());

    it('envía todos los campos editables en un FormData con PUT', async () => {
      await escribir('nombres', '  Camila Andrea ');
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      expect(peticion.request.method).toBe('PUT');
      const cuerpo = peticion.request.body as FormData;
      expect(cuerpo).toBeInstanceOf(FormData);
      expect(cuerpo.get('nombres')).toBe('Camila Andrea');
      expect(cuerpo.get('apellidos')).toBe('Restrepo Gómez');
      expect(cuerpo.has('lugarNacimiento')).toBe(false);
      expect(cuerpo.has('paisNacimiento')).toBe(false);
      expect(cuerpo.get('direccionFacturacion')).toBe('Cra. 8 #23-45, Pereira');
      expect(cuerpo.get('genero')).toBe('FEMENINO');
      expect(cuerpo.has('generoOtro')).toBe(false);
      expect(cuerpo.has('correo')).toBe(false);
      expect(cuerpo.get('suscritoNoticias')).toBe('true');
      expect(cuerpo.has('dni')).toBe(false);
      expect(cuerpo.has('usuario')).toBe(false);
      peticion.flush(datos);
      await asentar();
    });

    it('con datos inválidos no envía y marca el campo', async () => {
      await escribir('direccion-facturacion', 'Cra.');
      await enviar();
      await asentar();
      http.expectNone(URL_PERFIL);
      expect(el().textContent).toContain('La dirección debe tener de 5 a 150 caracteres.');
    });

    it('éxito: snack, actualiza el chip de la sesión y el formulario toma lo guardado', async () => {
      await escribir('nombres', 'Camila Andrea');
      await enviar();
      http
        .expectOne(URL_PERFIL)
        .flush({ ...datos, nombres: 'Camila Andrea', correo: 'nuevo@correo.com' });
      await asentar();
      expect(snack).toHaveBeenCalledWith(MENSAJE_PERFIL_GUARDADO, 'Entendido', { duration: 6000 });
      expect(sesion.usuario()?.nombres).toBe('Camila Andrea');
      expect(sesion.usuario()?.correo).toBe('nuevo@correo.com');
      expect(q<HTMLInputElement>('#correo')?.value).toBe('nuevo@correo.com');
    });

    it('400 por la dirección: el error va bajo el campo y el foco queda en él', async () => {
      await enviar();
      http.expectOne(URL_PERFIL).flush(
        {
          codigo: 'VALIDACION',
          mensaje: 'Revisa los datos.',
          errores: [{ campo: 'direccionFacturacion', mensaje: 'Dirección no válida.' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await asentar();
      expect(q('#direccion-facturacion')?.closest('app-campo-texto')?.textContent).toContain(
        'Dirección no válida.',
      );
      expect(document.activeElement).toBe(q('#direccion-facturacion'));
      expect(snack).not.toHaveBeenCalled();
    });

    it('400 por campo: cada mensaje va bajo su campo', async () => {
      await enviar();
      http.expectOne(URL_PERFIL).flush(
        {
          codigo: 'VALIDACION',
          errores: [
            { campo: 'nombres', mensaje: 'Nombre no válido.' },
            { campo: 'direccionFacturacion', mensaje: 'Dirección no válida.' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await asentar();
      expect(q('#nombres')?.closest('app-campo-texto')?.textContent).toContain('Nombre no válido.');
      expect(q('#direccion-facturacion')?.closest('app-campo-texto')?.textContent).toContain(
        'Dirección no válida.',
      );
      expect(document.activeElement).toBe(q('#nombres'));
    });

    it('error de imagen del servidor va bajo la foto', async () => {
      elegirArchivo(imagenValida());
      await fixture.whenStable();
      await enviar();
      http
        .expectOne(URL_PERFIL)
        .flush(
          { codigo: 'ARCHIVO_INVALIDO', mensaje: 'La imagen no es válida.' },
          { status: 400, statusText: 'Bad Request' },
        );
      await asentar();
      expect(q('.foto [role="alert"]')?.textContent).toContain('La imagen no es válida.');
    });

    it('503: aviso sobre el botón y se conservan el formulario y la foto elegida', async () => {
      await escribir('nombres', 'Camila Andrea');
      elegirArchivo(imagenValida());
      await fixture.whenStable();
      await enviar();
      http.expectOne(URL_PERFIL).flush(
        {
          codigo: 'ALMACENAMIENTO_NO_DISPONIBLE',
          mensaje: 'No pudimos guardar la imagen. Inténtalo de nuevo.',
        },
        { status: 503, statusText: 'Service Unavailable' },
      );
      await asentar();
      expect(q('.acciones app-aviso')?.textContent).toContain(
        'No pudimos guardar la imagen. Inténtalo de nuevo.',
      );
      expect(q<HTMLInputElement>('#nombres')?.value).toBe('Camila Andrea');
      expect(q('app-avatar img')?.getAttribute('src')).toBe('blob:vista');
      expect(snack).not.toHaveBeenCalled();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    });
  });

  describe('administrador (CC3)', () => {
    const perfilAdmin: PerfilDatos = {
      ...datos,
      direccionFacturacion: null,
      suscritoNoticias: null,
    };

    beforeEach(() => crear(perfilAdmin, 'ADMINISTRADOR'));

    it('HU-4.5: no ve el campo de dirección de facturación', () => {
      expect(q('#direccion-facturacion')).toBeNull();
      expect(el().textContent).not.toContain('Dirección de facturación');
    });

    it('HU-4.5: guarda sin enviar la dirección ni el correo ni el lugar', async () => {
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      const cuerpo = peticion.request.body as FormData;
      expect(cuerpo.has('direccionFacturacion')).toBe(false);
      expect(cuerpo.has('correo')).toBe(false);
      expect(cuerpo.has('lugarNacimiento')).toBe(false);
      expect(cuerpo.get('nombres')).toBe('Camila');
      peticion.flush(perfilAdmin);
      await asentar();
      expect(snack).toHaveBeenCalled();
    });

    it('sigue viendo el correo de solo lectura y no la suscripción', () => {
      expect(q<HTMLInputElement>('#correo')?.readOnly).toBe(true);
      expect(q('mat-slide-toggle')).toBeNull();
    });
  });

  describe('suscripción (HU-5)', () => {
    const interruptor = () => q<HTMLElement>('mat-slide-toggle');
    const boton = () => q<HTMLButtonElement>('mat-slide-toggle button');

    it('refleja el valor cargado (activo)', async () => {
      await crear({ ...datos, suscritoNoticias: true });
      expect(interruptor()).toBeTruthy();
      expect(boton()?.getAttribute('aria-checked')).toBe('true');
      expect(el().textContent).toContain('Suscripción a noticias y promociones');
      expect(el().textContent).toContain('Recibe ofertas y novedades de Aerolink en tu correo.');
    });

    it('refleja el valor cargado (inactivo)', async () => {
      await crear({ ...datos, suscritoNoticias: false });
      expect(boton()?.getAttribute('aria-checked')).toBe('false');
    });

    it('con suscritoNoticias null (administrador) no aparece y no se envía', async () => {
      await crear({ ...datos, suscritoNoticias: null });
      expect(interruptor()).toBeNull();
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      expect((peticion.request.body as FormData).has('suscritoNoticias')).toBe(false);
      peticion.flush({ ...datos, suscritoNoticias: null });
      await asentar();
    });

    it('al cambiarlo y guardar viaja como "false" y el estado queda con lo guardado', async () => {
      await crear({ ...datos, suscritoNoticias: true });
      boton()?.click();
      await fixture.whenStable();
      expect(boton()?.getAttribute('aria-checked')).toBe('false');
      http.expectNone(URL_PERFIL);
      await enviar();
      const peticion = http.expectOne(URL_PERFIL);
      expect((peticion.request.body as FormData).get('suscritoNoticias')).toBe('false');
      peticion.flush({ ...datos, suscritoNoticias: false });
      await asentar();
      expect(boton()?.getAttribute('aria-checked')).toBe('false');
    });

    it('se maneja con teclado (es un botón enfocable)', async () => {
      await crear();
      boton()?.focus();
      expect(document.activeElement).toBe(boton());
    });
  });
});
