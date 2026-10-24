import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { Administrador, PaginaAdministradores } from '../../core/modelos/administrador';
import { Administradores } from './administradores';

const URL = `${environment.apiUrl}/administradores`;

function admin(parcial: Partial<Administrador> & Pick<Administrador, 'id'>): Administrador {
  return {
    correo: `${parcial.id}@aerolink.com`,
    usuario: null,
    nombreCompleto: null,
    estado: 'PENDIENTE_REGISTRO',
    fechaCreacion: '2026-10-16T15:00:00.000Z',
    ...parcial,
  };
}

const pendiente = admin({ id: 'pend' });
const bloqueado = admin({
  id: 'bloq',
  estado: 'BLOQUEADO',
  usuario: 'varias',
  nombreCompleto: 'Valentina Arias',
  fechaCreacion: '2026-10-02T15:00:00.000Z',
});
const desactivado = admin({
  id: 'desa',
  estado: 'DESACTIVADO',
  usuario: 'fcardona',
  nombreCompleto: 'Felipe Cardona',
});
const activo = admin({
  id: 'acti',
  estado: 'ACTIVO',
  usuario: 'mduque',
  nombreCompleto: 'Marcela Duque',
});

const pagina = (
  elementos: Administrador[],
  total = elementos.length,
  numero = 1,
): PaginaAdministradores => ({ elementos, total, pagina: numero, tamano: 10 });

describe('Administradores', () => {
  let fixture: ComponentFixture<Administradores>;
  let http: HttpTestingController;
  let abrirAviso: ReturnType<typeof vi.spyOn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string) =>
    Array.from(el().querySelectorAll<T>(selector));
  const enOverlay = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(`.cdk-overlay-container ${selector}`);

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolver) => setTimeout(resolver, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const listaPedida = (estado: string | null, numero: number) =>
    http.expectOne(
      (r) =>
        r.url === URL &&
        r.method === 'GET' &&
        r.params.get('pagina') === String(numero) &&
        r.params.get('estado') === estado,
    );

  async function crear(
    movil = false,
    inicial = pagina([pendiente, bloqueado, desactivado, activo]),
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: movil, breakpoints: {} }) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    abrirAviso = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    fixture = TestBed.createComponent(Administradores);
    await fixture.whenStable();
    listaPedida(null, 1).flush(inicial);
    await asentar();
  }

  async function escribir(valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>('#correo-nuevo-administrador') as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function enviar(): Promise<void> {
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
  }

  /** Espera la petición: el diálogo tarda en cerrarse y recién entonces se llama a la API. */
  async function peticion(url: string) {
    let req: ReturnType<HttpTestingController['expectOne']> | undefined;
    await vi.waitFor(
      () => {
        req = http.expectOne(url);
      },
      { timeout: 3000 },
    );
    return req as ReturnType<HttpTestingController['expectOne']>;
  }

  const botonDeFila = (texto: string, correo: string) =>
    q<HTMLButtonElement>(`button[aria-label="${texto} a ${correo}"]`);

  async function pulsarYConfirmar(texto: string, correo: string): Promise<void> {
    botonDeFila(texto, correo)?.click();
    await asentar();
    expect(enOverlay('app-dialogo-confirmacion')).toBeTruthy();
    const confirmar = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container mat-dialog-actions button',
      ),
    ).find((b) => b.textContent?.trim() !== 'Cancelar');
    confirmar?.click();
    await asentar();
  }

  afterEach(() => {
    http.verify();
    TestBed.inject(MatSnackBar).dismiss();
    vi.restoreAllMocks();
  });

  describe('alta (HU-6)', () => {
    it('muestra el título, la etiqueta y el botón del mockup', async () => {
      await crear();
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(q('h1')?.textContent).toContain('Administradores del sistema');
      expect(el().textContent).toContain('Correo del nuevo administrador');
      expect(q('button[type="submit"]')?.textContent).toContain('Enviar credenciales temporales');
    });

    it('CC2: avisa junto al correo, como advertencia, que no se podrá cambiar después', async () => {
      await crear();
      const aviso = q('.alta app-aviso');
      expect(aviso?.classList).toContain('aviso--aviso');
      expect(aviso?.textContent).toContain('Revisa bien el correo: no se podrá cambiar después.');
      expect(aviso?.querySelector('mat-icon')?.textContent).toContain('warning');
      expect(q('#correo-nuevo-administrador')?.getAttribute('aria-describedby')).toBe(
        'correo-aviso',
      );
    });

    it('HU-6.1: envía el correo, avisa, deja el campo vacío y recarga la página 1', async () => {
      await crear();
      await escribir('  Nuevo.Admin@Aerolink.com ');
      await enviar();
      const req = http.expectOne((r) => r.url === URL && r.method === 'POST');
      expect(req.request.body).toEqual({ correo: 'Nuevo.Admin@Aerolink.com' });
      req.flush(admin({ id: 'nuevo', correo: 'nuevo.admin@aerolink.com' }));
      await asentar();

      expect(abrirAviso).toHaveBeenCalledWith(
        'Enviamos las credenciales a nuevo.admin@aerolink.com.',
        'Entendido',
        expect.anything(),
      );
      expect(q<HTMLInputElement>('#correo-nuevo-administrador')?.value).toBe('');
      expect(q('form mat-error')).toBeNull();
      listaPedida(null, 1).flush(pagina([pendiente]));
      await asentar();
    });

    it('con el correo vacío o con formato inválido no envía y lleva el foco al campo', async () => {
      await crear();
      await enviar();
      http.expectNone((r) => r.method === 'POST');
      expect(q('mat-error')?.textContent).toContain('Este campo es obligatorio.');
      expect(document.activeElement?.id).toBe('correo-nuevo-administrador');

      await escribir('no-es-un-correo');
      await enviar();
      http.expectNone((r) => r.method === 'POST');
      expect(q('mat-error')?.textContent).toContain('El correo no tiene un formato válido.');
    });

    it('HU-6.2: un 409 se muestra bajo el campo y conserva el texto', async () => {
      await crear();
      await escribir('repetido@aerolink.com');
      await enviar();
      http
        .expectOne((r) => r.method === 'POST')
        .flush(
          {
            codigo: 'DATO_REPETIDO',
            mensaje: 'Ese correo ya está registrado.',
            errores: [{ campo: 'correo', mensaje: 'Ese correo ya está registrado.' }],
          },
          { status: 409, statusText: 'Conflict' },
        );
      await asentar();
      expect(q('form mat-error')?.textContent).toContain('Ese correo ya está registrado.');
      expect(q<HTMLInputElement>('#correo-nuevo-administrador')?.value).toBe(
        'repetido@aerolink.com',
      );
      expect(abrirAviso).not.toHaveBeenCalled();
    });

    it('sin conexión muestra el mensaje en español', async () => {
      await crear();
      await escribir('nuevo@aerolink.com');
      await enviar();
      http.expectOne((r) => r.method === 'POST').error(new ProgressEvent('error'));
      await asentar();
      expect(q('app-aviso.aviso--error')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
    });

    it('mientras envía, el botón se deshabilita y muestra el spinner', async () => {
      await crear();
      await escribir('nuevo@aerolink.com');
      await enviar();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
      expect(q('button[type="submit"] mat-spinner')).toBeTruthy();
      http.expectOne((r) => r.method === 'POST').flush({}, { status: 500, statusText: 'Error' });
      await asentar();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    });
  });

  describe('lista (HU-8)', () => {
    it('HU-8.1: tabla con encabezados, insignias, fechas dd/MM/yyyy y datos pendientes', async () => {
      await crear();
      const encabezados = qa('th').map((th) => th.textContent?.trim());
      expect(encabezados).toEqual([
        'Correo',
        'Usuario',
        'Nombre completo',
        'Estado',
        'Creado',
        'Acciones',
      ]);
      expect(qa('tr[mat-row]').length).toBe(4);
      const primera = qa('tr[mat-row]')[0];
      expect(primera.textContent).toContain('pend@aerolink.com');
      expect(primera.textContent).toContain('pendiente');
      expect(primera.textContent).toContain('16/10/2026');
      expect(primera.querySelector('app-insignia-estado')?.textContent).toContain('Pendiente');
      expect(qa('app-insignia-estado span').map((i) => i.textContent?.trim())).toEqual([
        'Pendiente',
        'Bloqueado',
        'Desactivado',
        'Activo',
      ]);
    });

    it('HU-8.1: la fecha usa la hora de Colombia (UTC-5)', async () => {
      await crear(
        false,
        pagina([admin({ id: 'tarde', fechaCreacion: '2026-10-17T02:30:00.000Z' })]),
      );
      expect(q('tr[mat-row]')?.textContent).toContain('16/10/2026');
    });

    it('cada estado muestra sus botones, con nombre accesible', async () => {
      await crear();
      const botones = (id: string) =>
        qa<HTMLButtonElement>('tr[mat-row]')[
          ['pend', 'bloq', 'desa', 'acti'].indexOf(id)
        ].querySelectorAll('button');
      const etiquetas = (id: string) =>
        Array.from(botones(id)).map((b) => b.getAttribute('aria-label'));
      expect(etiquetas('pend')).toEqual([
        'Reenviar clave a pend@aerolink.com',
        'Eliminar a pend@aerolink.com',
      ]);
      expect(etiquetas('bloq')).toEqual([
        'Desactivar a bloq@aerolink.com',
        'Eliminar a bloq@aerolink.com',
      ]);
      expect(etiquetas('desa')).toEqual([
        'Reactivar a desa@aerolink.com',
        'Eliminar a desa@aerolink.com',
      ]);
      expect(etiquetas('acti')).toEqual([
        'Desactivar a acti@aerolink.com',
        'Eliminar a acti@aerolink.com',
      ]);
    });

    it('«Eliminar» va siempre en su propio contenedor, aparte de la acción que cambia', async () => {
      await crear();
      const filas = qa('tr[mat-row]');
      expect(filas.length).toBe(4);
      for (const fila of filas) {
        const variable = fila.querySelector('.acciones__variable button');
        const eliminar = fila.querySelector('.acciones__eliminar button');
        expect(variable?.textContent).not.toContain('Eliminar');
        expect(eliminar?.textContent?.trim()).toBe('Eliminar');
      }
      expect(
        filas.map((f) => f.querySelector('.acciones__variable button')?.textContent?.trim()),
      ).toEqual(['Reenviar clave', 'Desactivar', 'Reactivar', 'Desactivar']);
    });

    it('el paginador muestra «Filas por página: 10» como el mockup', async () => {
      await crear();
      expect(q('mat-paginator')?.textContent).toContain('Filas por página:');
      expect(q('mat-paginator')?.textContent).toContain('10');
    });

    it('HU-8.1: sin administradores muestra el estado vacío', async () => {
      await crear(false, pagina([]));
      expect(q('.vacio')?.textContent).toContain('Aún no hay administradores.');
      expect(q('table')).toBeNull();
    });

    it('un filtro sin resultados muestra el vacío del filtro', async () => {
      await crear();
      q('mat-chip-option:nth-child(3)')?.querySelector<HTMLElement>('button')?.click();
      await asentar();
      listaPedida('BLOQUEADO', 1).flush(pagina([]));
      await asentar();
      expect(q('.vacio')?.textContent).toContain('No hay administradores con este estado.');
    });

    it('el filtro pide el estado y vuelve a la página 1', async () => {
      await crear(false, pagina([activo], 25));
      qa<HTMLElement>('mat-paginator button')
        .find((b) => b.getAttribute('aria-label') === 'Página siguiente')
        ?.click();
      await asentar();
      listaPedida(null, 2).flush(pagina([bloqueado], 25, 2));
      await asentar();

      const chip = qa('mat-chip-option').find((c) => c.textContent?.includes('Activo'));
      chip?.querySelector<HTMLElement>('button')?.click();
      await asentar();
      listaPedida('ACTIVO', 1).flush(pagina([activo]));
      await asentar();
      expect(qa('tr[mat-row]').length).toBe(1);
    });

    it('el paginador está en español y cambia de página', async () => {
      await crear(false, pagina([activo, bloqueado], 12));
      expect(q('.mat-mdc-paginator-range-label')?.textContent).toContain('1–10 de 12');
      qa<HTMLElement>('mat-paginator button')
        .find((b) => b.getAttribute('aria-label') === 'Página siguiente')
        ?.click();
      await asentar();
      listaPedida(null, 2).flush(pagina([desactivado, pendiente], 12, 2));
      await asentar();
      expect(q('.mat-mdc-paginator-range-label')?.textContent).toContain('11–12 de 12');
    });

    it('un error al cargar muestra el aviso y «Reintentar» vuelve a pedir', async () => {
      TestBed.configureTestingModule({
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      abrirAviso = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
      fixture = TestBed.createComponent(Administradores);
      await fixture.whenStable();
      listaPedida(null, 1).error(new ProgressEvent('error'));
      await asentar();
      expect(q('.carga-error app-aviso')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
      q<HTMLButtonElement>('.carga-error button')?.click();
      await asentar();
      listaPedida(null, 1).flush(pagina([activo]));
      await asentar();
      expect(q('.carga-error')).toBeNull();
      expect(qa('tr[mat-row]').length).toBe(1);
    });

    it('en móvil muestra tarjetas con las mismas acciones y una lista para el filtro', async () => {
      await crear(true);
      expect(q('table')).toBeNull();
      expect(q('mat-chip-listbox')).toBeNull();
      expect(q('mat-select')).toBeTruthy();
      const tarjetas = qa('li.tarjeta');
      expect(tarjetas.length).toBe(4);
      expect(tarjetas[0].textContent).toContain('Sin nombre aún');
      expect(tarjetas[0].textContent).toContain('Usuario pendiente');
      expect(tarjetas[1].textContent).toContain('@varias');
      expect(tarjetas[1].textContent).toContain('02/10/2026');
      expect(botonDeFila('Reenviar clave', 'pend@aerolink.com')).toBeTruthy();
      expect(botonDeFila('Desactivar', 'bloq@aerolink.com')).toBeTruthy();
      for (const tarjeta of tarjetas) {
        expect(tarjeta.querySelector('.acciones__eliminar button')?.textContent?.trim()).toBe(
          'Eliminar',
        );
      }
    });
  });

  describe('acciones (HU-8)', () => {
    it('Reenviar clave llama a la API sin diálogo y avisa con el mensaje del servidor', async () => {
      await crear();
      botonDeFila('Reenviar clave', 'pend@aerolink.com')?.click();
      await asentar();
      expect(enOverlay('app-dialogo-confirmacion')).toBeNull();
      http
        .expectOne(`${URL}/pend/reenviar-clave`)
        .flush({ mensaje: 'Enviamos una nueva clave inicial a pend@aerolink.com.' });
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'Enviamos una nueva clave inicial a pend@aerolink.com.',
        'Entendido',
        expect.anything(),
      );
    });

    it('HU-8.2: confirmar «Desactivar» llama a la API, avisa y recarga', async () => {
      await crear();
      botonDeFila('Desactivar', 'acti@aerolink.com')?.click();
      await asentar();
      expect(enOverlay('mat-dialog-container h2')?.textContent).toContain(
        '¿Desactivar a acti@aerolink.com?',
      );
      http.expectNone(`${URL}/acti/desactivar`);
      const confirmar = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      ).find((b) => b.textContent?.includes('Desactivar'));
      confirmar?.click();
      await asentar();
      (await peticion(`${URL}/acti/desactivar`)).flush({ ...activo, estado: 'DESACTIVADO' });
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'Desactivaste a acti@aerolink.com.',
        'Entendido',
        expect.anything(),
      );
      listaPedida(null, 1).flush(pagina([{ ...activo, estado: 'DESACTIVADO' }]));
      await asentar();
      expect(botonDeFila('Reactivar', 'acti@aerolink.com')).toBeTruthy();
    });

    it('HU-8.3: confirmar «Reactivar» llama a la API', async () => {
      await crear();
      await pulsarYConfirmar('Reactivar', 'desa@aerolink.com');
      (await peticion(`${URL}/desa/reactivar`)).flush({ ...desactivado, estado: 'ACTIVO' });
      await asentar();
      listaPedida(null, 1).flush(pagina([activo]));
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'Reactivaste a desa@aerolink.com.',
        'Entendido',
        expect.anything(),
      );
    });

    it('HU-8.5: confirmar «Eliminar» llama a DELETE; el diálogo de un pendiente avisa que se borra', async () => {
      await crear();
      botonDeFila('Eliminar', 'pend@aerolink.com')?.click();
      await asentar();
      expect(enOverlay('mat-dialog-content')?.textContent).toContain('se borra por completo');
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      )
        .find((b) => b.textContent?.includes('Eliminar'))
        ?.click();
      await asentar();
      const req = await peticion(`${URL}/pend`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'Eliminaste a pend@aerolink.com.',
        'Entendido',
        expect.anything(),
      );
      listaPedida(null, 1).flush(pagina([activo]));
      await asentar();
    });

    it('«Cancelar» no llama a la API', async () => {
      await crear();
      botonDeFila('Eliminar', 'acti@aerolink.com')?.click();
      await asentar();
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      )
        .find((b) => b.textContent?.includes('Cancelar'))
        ?.click();
      await asentar();
      http.expectNone(`${URL}/acti`);
      expect(abrirAviso).not.toHaveBeenCalled();
    });

    it('Escape cierra el diálogo y no llama a la API', async () => {
      await crear();
      botonDeFila('Desactivar', 'acti@aerolink.com')?.click();
      await asentar();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
      enOverlay('mat-dialog-container')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
      await asentar();
      http.expectNone(`${URL}/acti/desactivar`);
    });

    it('hacer otra acción limpia el 409 mostrado bajo el campo del alta', async () => {
      await crear();
      await escribir('repetido@aerolink.com');
      await enviar();
      http
        .expectOne((r) => r.method === 'POST')
        .flush(
          {
            codigo: 'DATO_REPETIDO',
            mensaje: 'Ese correo ya está registrado.',
            errores: [{ campo: 'correo', mensaje: 'Ese correo ya está registrado.' }],
          },
          { status: 409, statusText: 'Conflict' },
        );
      await asentar();
      expect(q('form mat-error')).toBeTruthy();
      botonDeFila('Reenviar clave', 'pend@aerolink.com')?.click();
      await asentar();
      http.expectOne(`${URL}/pend/reenviar-clave`).flush({ mensaje: 'Listo.' });
      await asentar();
      expect(q('form mat-error')).toBeNull();
    });

    it('HU-8.6: un 409 muestra el aviso del backend y recarga la lista', async () => {
      await crear();
      await pulsarYConfirmar('Desactivar', 'acti@aerolink.com');
      (await peticion(`${URL}/acti/desactivar`)).flush(
        { codigo: 'CONFLICTO', mensaje: 'Este administrador ya está desactivado.' },
        { status: 409, statusText: 'Conflict' },
      );
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'Este administrador ya está desactivado.',
        'Entendido',
        expect.anything(),
      );
      listaPedida(null, 1).flush(pagina([{ ...activo, estado: 'DESACTIVADO' }]));
      await asentar();
    });

    it('HU-8.6: un error al reenviar la clave (409) avisa y también recarga la lista', async () => {
      await crear();
      botonDeFila('Reenviar clave', 'pend@aerolink.com')?.click();
      await asentar();
      http
        .expectOne(`${URL}/pend/reenviar-clave`)
        .flush(
          { codigo: 'CONFLICTO', mensaje: 'Este administrador ya completó su registro.' },
          { status: 409, statusText: 'Conflict' },
        );
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'Este administrador ya completó su registro.',
        'Entendido',
        expect.anything(),
      );
      listaPedida(null, 1).flush(pagina([{ ...pendiente, estado: 'ACTIVO' }]));
      await asentar();
      expect(botonDeFila('Desactivar', 'pend@aerolink.com')).toBeTruthy();
    });

    it('HU-8.6: un 404 muestra el aviso y recarga', async () => {
      await crear();
      await pulsarYConfirmar('Eliminar', 'acti@aerolink.com');
      (await peticion(`${URL}/acti`)).flush(
        { codigo: 'NO_ENCONTRADO', mensaje: 'No se encontró el administrador.' },
        { status: 404, statusText: 'Not Found' },
      );
      await asentar();
      expect(abrirAviso).toHaveBeenCalledWith(
        'No se encontró el administrador.',
        'Entendido',
        expect.anything(),
      );
      listaPedida(null, 1).flush(pagina([]));
      await asentar();
    });

    it('si la página actual queda vacía tras una acción, vuelve a la anterior', async () => {
      await crear(false, pagina([activo], 11));
      qa<HTMLElement>('mat-paginator button')
        .find((b) => b.getAttribute('aria-label') === 'Página siguiente')
        ?.click();
      await asentar();
      listaPedida(null, 2).flush(pagina([bloqueado], 11, 2));
      await asentar();

      await pulsarYConfirmar('Eliminar', 'bloq@aerolink.com');
      (await peticion(`${URL}/bloq`)).flush(null, { status: 204, statusText: 'No Content' });
      await asentar();
      listaPedida(null, 2).flush(pagina([], 10, 2));
      await asentar();
      listaPedida(null, 1).flush(pagina([activo], 10, 1));
      await asentar();
      expect(qa('tr[mat-row]').length).toBe(1);
    });
  });
});
