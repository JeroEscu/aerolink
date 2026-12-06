import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { vi } from 'vitest';
import { Ciudad, VueloDestacado } from '../../core/modelos/vuelo';
import { RecomendacionesApiService } from '../../core/recomendaciones/recomendaciones-api.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { rangoFechasVuelo } from '../../core/vuelos/horizonte';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { Inicio } from './inicio';

const salida = (fecha: string, hora: string, zona = 'UTC-5') => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora,
  ciudad: 'Medellín',
  zona,
});

/** Estado con el que el inicio abre la búsqueda: bajar a los resultados. */
const ESTADO_BUSQUEDA = { irAResultados: true };

/** Deja pasar el tiempo mínimo de la carga del botón. */
const esperarCarga = () => new Promise<void>((r) => setTimeout(r, 550));

function vuelo(parcial: Partial<VueloDestacado> & Pick<VueloDestacado, 'codigo'>): VueloDestacado {
  return {
    tipo: 'NACIONAL',
    origen: 'Medellín',
    destino: 'Bogotá',
    salida: salida('21/11/2026', '13:00'),
    costoDesde: 205000,
    promocion: null,
    precioDesde: 205000,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    ...parcial,
  };
}

const ciudades: Ciudad[] = [
  {
    id: 'c-med',
    nombre: 'Medellín',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  },
  {
    id: 'c-bog',
    nombre: 'Bogotá',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  },
];

describe('Inicio', () => {
  let fixture: ComponentFixture<Inicio>;
  const destacados = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function crear(respuesta: VueloDestacado[] | Error) {
    destacados.mockReset();
    if (respuesta instanceof Error) {
      destacados.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    } else {
      destacados.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: VuelosApiService,
          useValue: { destacados, ciudades: () => Promise.resolve(ciudades) },
        },
      ],
    });
    fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('tiene un único h1, el buscador y los enlaces a «Ver todos los vuelos» y a noticias', async () => {
    await crear([]);
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('h1')?.textContent).toContain('Encuentra tu próximo vuelo');
    expect(el().querySelector('label[for="inicio-fecha"]')?.textContent).toBe('Fecha');
    const hrefs = Array.from(el().querySelectorAll('a.enlace-flecha')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['/vuelos', '/noticias']);
  });

  it('muestra cada vuelo con código, tipo, ruta, fecha con hora y zona, y el precio «desde»', async () => {
    await crear([
      vuelo({ codigo: 1029 }),
      vuelo({
        codigo: 1024,
        tipo: 'INTERNACIONAL',
        origen: 'Cartagena',
        destino: 'Miami',
        costoDesde: 1150000,
        precioDesde: 1150000,
        salida: salida('24/11/2026', '08:05'),
      }),
    ]);
    const tarjetas = Array.from(el().querySelectorAll('li.tarjeta'));
    expect(tarjetas.length).toBe(2);
    const primera = tarjetas[0].textContent?.replace(/\s+/g, ' ') ?? '';
    expect(primera).toContain('Vuelo 1029');
    expect(primera).toContain('Nacional');
    expect(primera).toContain('Medellín → Bogotá');
    expect(primera).toContain('21/11/2026 · 13:00 · UTC-5');
    expect(primera).toContain('Desde$205.000');
    expect(tarjetas[1].textContent).toContain('Internacional');
    expect(tarjetas[1].textContent).toContain('$1.150.000');
    expect(tarjetas[0].querySelector('a')?.getAttribute('href')).toBe('/vuelos/1029');
  });

  it('el enlace de cada vuelo destacado pasa el inicio como origen', async () => {
    await crear([vuelo({ codigo: 1029 }), vuelo({ codigo: 1030 })]);
    const enlaces = fixture.debugElement.queryAll(By.css('a.tarjeta__enlace'));
    expect(enlaces.length).toBe(2);
    for (const e of enlaces) {
      expect(e.injector.get(RouterLink).state).toEqual({ volverA: '/' });
    }
  });

  it('con promoción muestra el costo base tachado, el porcentaje y el precio final', async () => {
    await crear([
      vuelo({ codigo: 1011, costoDesde: 210000, promocion: 25, precioDesde: 157500 }),
      vuelo({ codigo: 1012 }),
    ]);
    const tarjetas = Array.from(el().querySelectorAll('li.tarjeta'));
    expect(tarjetas[0].querySelector('s')?.textContent).toContain('$210.000');
    expect(tarjetas[0].querySelector('.promo')?.textContent).toContain('-25 %');
    expect(tarjetas[0].querySelector('.tarjeta__precio strong')?.textContent).toContain('$157.500');
    expect(tarjetas[0].querySelector('.solo-lectores + .visual')).not.toBeNull();
    expect(tarjetas[1].querySelector('s')).toBeNull();
    expect(tarjetas[1].querySelector('.promo')).toBeNull();
  });

  it('ninguna tarjeta dice «Agotado» y cada una muestra su precio «desde»', async () => {
    await crear([
      vuelo({ codigo: 1023 }),
      vuelo({ codigo: 1022, costoDesde: 900000, precioDesde: 900000 }),
    ]);
    expect(el().querySelector('.agotado')).toBeNull();
    expect(texto()).not.toContain('Agotado');
    const tarjetas = Array.from(el().querySelectorAll('li.tarjeta'));
    expect(tarjetas.length).toBe(2);
    expect(tarjetas[1].textContent).toContain('$900.000');
  });

  it('usa la URL de imagen de la API, que puede ser la imagen predeterminada', async () => {
    await crear([vuelo({ codigo: 1 })]);
    expect(el().querySelector('li.tarjeta img')?.getAttribute('src')).toContain('vuelo1.jpg');
  });

  it('sin vuelos con cupo muestra el vacío con el enlace «Ver todos los vuelos»', async () => {
    await crear([]);
    const vacio = el().querySelector('.vacio')!;
    expect(vacio.textContent).toContain('No hay vuelos con cupos por ahora');
    expect(el().querySelector('li.tarjeta')).toBeNull();
    const enlace = vacio.querySelector('a')!;
    expect(enlace.textContent).toContain('Ver todos los vuelos');
    expect(enlace.getAttribute('href')).toBe('/vuelos');
  });

  it('si falla la carga, muestra el error y permite reintentar', async () => {
    await crear(new Error('x'));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    destacados.mockResolvedValue([vuelo({ codigo: 5 })]);
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelectorAll('li.tarjeta').length).toBe(1);
  });

  it('el selector de pasajeros va de 1 a 5', async () => {
    await crear([]);
    const quitar = el().querySelector<HTMLButtonElement>(
      'button[aria-label="Quitar un pasajero"]',
    )!;
    const agregar = el().querySelector<HTMLButtonElement>(
      'button[aria-label="Agregar un pasajero"]',
    )!;
    expect(quitar.disabled).toBe(true);
    for (let i = 0; i < 6; i++) {
      agregar.click();
      fixture.detectChanges();
    }
    expect(el().querySelector('output')?.textContent).toBe('5');
    expect(agregar.disabled).toBe(true);
  });

  it('«Buscar vuelos» abre /vuelos en el flujo 1 de solo ida con los parámetros del buscador', async () => {
    await crear([]);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const componente = fixture.componentInstance as unknown as {
      formulario: { patchValue(v: object): void };
      origen: { set(v: string): void };
      destino: { set(v: string): void };
    };
    componente.origen.set('c-med');
    componente.destino.set('c-bog');
    const { min } = rangoFechasVuelo();
    const dia = new Date(min.getFullYear(), min.getMonth(), min.getDate() + 7);
    const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`;
    componente.formulario.patchValue({ fecha: dia });
    el().querySelector<HTMLButtonElement>('button.buscador__accion')?.click();
    await esperarCarga();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: {
        viaje: 'SOLO_IDA',
        origen: 'c-med',
        destino: 'c-bog',
        fechaIda: iso,
      },
      state: ESTADO_BUSQUEDA,
    });
  });

  it('en «Solo ida» origen y destino ofrecen «Cualquier origen» y «Cualquier destino» primero', async () => {
    await crear([]);
    const selectores =
      await TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(MatSelectHarness);
    expect(selectores.length).toBe(2);
    const esperado = [
      ['Cualquier origen', 'Medellín', 'Bogotá'],
      ['Cualquier destino', 'Medellín', 'Bogotá'],
    ];
    for (const [i, selector] of selectores.entries()) {
      await selector.open();
      const textos = await Promise.all((await selector.getOptions()).map((o) => o.getText()));
      await selector.close();
      expect(textos).toEqual(esperado[i]);
    }
  });

  it('con 2 pasajeros los envía en la URL', async () => {
    await crear([]);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const componente = fixture.componentInstance as unknown as {
      formulario: { patchValue(v: object): void };
      origen: { set(v: string): void };
      destino: { set(v: string): void };
    };
    componente.origen.set('c-med');
    componente.destino.set('c-bog');
    const { min } = rangoFechasVuelo();
    componente.formulario.patchValue({ fecha: min });
    el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')?.click();
    el().querySelector<HTMLButtonElement>('button.buscador__accion')?.click();
    await esperarCarga();
    const { queryParams } = navegar.mock.calls[0][1] as { queryParams: Record<string, string> };
    expect(queryParams['pasajeros']).toBe('2');
  });

  it('carga las ciudades del catálogo en el buscador', async () => {
    await crear([]);
    const componente = fixture.componentInstance as unknown as { ciudades(): Ciudad[] };
    expect(componente.ciudades().map((c) => c.nombre)).toEqual(['Medellín', 'Bogotá']);
  });

  describe('fecha por calendario', () => {
    const campo = () => el().querySelector<HTMLInputElement>('#inicio-fecha') as HTMLInputElement;
    const borrar = () =>
      el().querySelector<HTMLButtonElement>('button[aria-label="Borrar la fecha"]');
    const comp = () =>
      fixture.componentInstance as unknown as {
        formulario: {
          patchValue(v: object): void;
          controls: { fecha: { value: Date | null; errors: object | null } };
        };
      };

    it('el campo es de solo lectura y Enter no envía el formulario', async () => {
      await crear([]);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      expect(campo().readOnly).toBe(true);
      // m8: un campo de solo lectura no sugiere que se pueda escribir.
      expect(campo().hasAttribute('placeholder')).toBe(false);
      campo().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      fixture.detectChanges();
      expect(navegar).not.toHaveBeenCalled();
    });

    it('una fecha antes de hoy o después de hoy + 365 es inválida; los extremos sí valen', async () => {
      await crear([]);
      const { min, max } = rangoFechasVuelo();
      const dia = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
      const errores = (f: Date) => {
        comp().formulario.patchValue({ fecha: f });
        fixture.detectChanges();
        return comp().formulario.controls.fecha.errors;
      };
      expect(errores(dia(min, -1))).not.toBeNull();
      expect(errores(min)).toBeNull();
      expect(errores(max)).toBeNull();
      expect(errores(dia(max, 1))).not.toBeNull();
    });

    it('«Borrar la fecha» solo aparece con fecha y vacía el campo', async () => {
      await crear([]);
      expect(borrar()).toBeNull();
      comp().formulario.patchValue({ fecha: rangoFechasVuelo().min });
      fixture.detectChanges();
      expect(borrar()).not.toBeNull();
      borrar()?.click();
      fixture.detectChanges();
      expect(comp().formulario.controls.fecha.value).toBeNull();
      expect(borrar()).toBeNull();
    });

    it('con una fecha fuera del rango no navega y muestra el mensaje con el último día', async () => {
      await crear([]);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      comp().formulario.patchValue({ fecha: new Date(2000, 0, 1) });
      el().querySelector<HTMLButtonElement>('button.buscador__accion')?.click();
      fixture.detectChanges();
      expect(navegar).not.toHaveBeenCalled();
      expect(texto()).toContain('Elige una fecha entre hoy y el ');
      // El error de rango lleva icono y texto.
      const error = el()
        .querySelector('label[for="inicio-fecha"]')!
        .closest('.campo')!
        .querySelector('mat-error');
      expect(error?.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
      expect(error?.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
      expect(error?.textContent).toContain('Elige una fecha entre hoy y el ');
    });
  });
});

describe('Inicio: flujo 1', () => {
  const ID_BOG = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
  const ID_MED = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';
  const { min, max } = rangoFechasVuelo();
  const dia = (n: number) => new Date(min.getFullYear(), min.getMonth(), min.getDate() + n);
  const dos = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const dmy = (d: Date) => `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;

  let harness: RouterTestingHarness;
  const el = () => harness.fixture.nativeElement as HTMLElement;
  const campo = (id: string) => el().querySelector<HTMLInputElement>(`#${id}`);
  const botonBuscar = () => el().querySelector<HTMLButtonElement>('button.buscador__accion')!;
  const comp = () =>
    harness.routeDebugElement!.componentInstance as unknown as {
      formulario: {
        patchValue(v: object): void;
        controls: { regreso: { errors: object | null } };
      };
      origen: { (): string; set(v: string): void };
      destino: { (): string; set(v: string): void };
      pasajeros(): number;
    };

  async function abrir(url = '/'): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: Inicio }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: VuelosApiService,
          useValue: {
            destacados: () => Promise.resolve([]),
            ciudades: () =>
              Promise.resolve(ciudades.map((c, i) => ({ ...c, id: i === 0 ? ID_MED : ID_BOG }))),
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, Inicio);
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function elegirModo(nombre: string): Promise<void> {
    const toggle = Array.from(
      el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button'),
    ).find((b) => b.textContent?.trim() === nombre)!;
    toggle.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  const modoMarcado = () =>
    Array.from(el().querySelectorAll('mat-button-toggle'))
      .filter((t) => t.classList.contains('mat-button-toggle-checked'))
      .map((t) => t.textContent?.trim());

  afterEach(() => harness?.fixture.destroy());

  it('abre en «Solo ida», con un solo campo de fecha y el grupo con nombre accesible', async () => {
    await abrir();
    const grupo = el().querySelector('mat-button-toggle-group')!;
    expect(grupo.getAttribute('aria-label')).toBe('Tipo de viaje');
    expect(grupo.getAttribute('role')).toBe('radiogroup');
    expect(modoMarcado()).toEqual(['Solo ida']);
    expect(campo('inicio-fecha')).not.toBeNull();
    expect(campo('inicio-ida')).toBeNull();
    expect(campo('inicio-regreso')).toBeNull();
    expect(el().querySelector('label[for="inicio-fecha"]')?.textContent).toBe('Fecha');
    // Nada se marca como error antes de pulsar «Buscar vuelos».
    expect(el().querySelector('mat-error')).toBeNull();
    expect(el().querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it('«Ida y vuelta» muestra «Salida» y «Regreso» en lugar de «Fecha»', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    expect(campo('inicio-fecha')).toBeNull();
    expect(campo('inicio-ida')).not.toBeNull();
    expect(campo('inicio-regreso')).not.toBeNull();
    expect(el().querySelector('label[for="inicio-ida"]')?.textContent).toBe('Salida');
    expect(el().querySelector('label[for="inicio-regreso"]')?.textContent).toBe('Regreso');
    expect(campo('inicio-ida')!.readOnly).toBe(true);
    expect(campo('inicio-regreso')!.readOnly).toBe(true);
  });

  const mensajes = () =>
    Array.from(el().querySelectorAll('mat-error')).map((e) =>
      (e.textContent ?? '').replace(/\s+/g, ' ').replace('error', '').trim(),
    );

  it('«Ida y vuelta» vacío: «Buscar vuelos» muestra un error por campo, no navega y el foco va al origen', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navegar).not.toHaveBeenCalled();
    expect(mensajes()).toEqual([
      'Elige el origen',
      'Elige el destino',
      'Elige la fecha',
      'Elige el regreso',
    ]);
    expect(el().querySelector('mat-error mat-icon')?.textContent?.trim()).toBe('error');
    expect(el().querySelector('mat-error mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(document.activeElement?.id).toBe('inicio-origen');
  });

  it('el error desaparece al completar el campo y el foco va al siguiente con error', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    comp().origen.set(ID_BOG);
    harness.detectChanges();
    expect(mensajes()).toEqual(['Elige el destino', 'Elige la fecha', 'Elige el regreso']);
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navegar).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('inicio-destino');
    comp().destino.set(ID_MED);
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(mensajes()).toEqual(['Elige la fecha', 'Elige el regreso']);
    expect(document.activeElement?.id).toBe('inicio-ida');
  });

  it('«Ida y vuelta» sin regreso muestra «Elige el regreso» bajo ese campo y no navega', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await elegirModo('Ida y vuelta');
    comp().origen.set(ID_BOG);
    comp().destino.set(ID_MED);
    comp().formulario.patchValue({ ida: dia(3) });
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navegar).not.toHaveBeenCalled();
    expect(mensajes()).toEqual(['Elige el regreso']);
    expect(document.activeElement?.id).toBe('inicio-regreso');
    expect(
      el()
        .querySelector('label[for="inicio-regreso"]')!
        .closest('.campo')!
        .querySelector('mat-error')?.textContent,
    ).toContain('Elige el regreso');
  });

  it('con todos los errores a la vez cada campo trae el suyo, en una línea', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(mensajes()).toEqual([
      'Elige el origen',
      'Elige el destino',
      'Elige la fecha',
      'Elige el regreso',
    ]);
    // Los cuatro campos y nada más.
    expect(el().querySelectorAll('mat-error').length).toBe(4);
  });

  it('al cambiar de tipo de viaje los errores vuelven a esconderse hasta el próximo envío', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    botonBuscar().click();
    harness.detectChanges();
    expect(mensajes().length).toBe(4);
    await elegirModo('Solo ida');
    expect(mensajes()).toEqual([]);
  });

  it('el regreso no admite días antes de la ida ni después de hoy + 365; la ida sí vale', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    const ida = dia(5);
    comp().formulario.patchValue({ ida });
    harness.detectChanges();
    expect(campo('inicio-ida')!.getAttribute('min')).toBe(iso(min));
    expect(campo('inicio-ida')!.getAttribute('max')).toBe(iso(max));
    expect(campo('inicio-regreso')!.getAttribute('min')).toBe(iso(ida));
    expect(campo('inicio-regreso')!.getAttribute('max')).toBe(iso(max));

    const errores = (f: Date) => {
      comp().formulario.patchValue({ regreso: f });
      harness.detectChanges();
      return comp().formulario.controls.regreso.errors;
    };
    expect(errores(dia(4))).not.toBeNull();
    expect(errores(ida)).toBeNull();
    expect(errores(max)).toBeNull();
    expect(errores(new Date(max.getFullYear(), max.getMonth(), max.getDate() + 1))).not.toBeNull();
  });

  it('si la ida cambia y queda después del regreso, el regreso se vacía', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    comp().formulario.patchValue({ ida: dia(3), regreso: dia(6) });
    harness.detectChanges();
    expect(campo('inicio-regreso')!.value).toBe(dmy(dia(6)));
    comp().formulario.patchValue({ ida: dia(8) });
    harness.detectChanges();
    expect(campo('inicio-regreso')!.value).toBe('');
    expect(campo('inicio-regreso')!.getAttribute('min')).toBe(iso(dia(8)));
  });

  it('«Buscar» de ida y vuelta abre /vuelos?viaje=IDA_Y_VUELTA con ruta, fechas y pasajeros en la URL', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await elegirModo('Ida y vuelta');
    comp().formulario.patchValue({ ida: dia(3), regreso: dia(6) });
    comp().origen.set(ID_BOG);
    comp().destino.set(ID_MED);
    el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
    botonBuscar().click();
    await esperarCarga();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: {
        viaje: 'IDA_Y_VUELTA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: iso(dia(3)),
        fechaRegreso: iso(dia(6)),
        pasajeros: '2',
      },
      state: ESTADO_BUSQUEDA,
    });
  });

  it('solo ida abre /vuelos con viaje=SOLO_IDA, la ruta, la fecha y los pasajeros, aunque antes se haya elegido ida y vuelta', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await elegirModo('Ida y vuelta');
    await elegirModo('Solo ida');
    comp().origen.set(ID_BOG);
    comp().destino.set(ID_MED);
    comp().formulario.patchValue({ fecha: dia(4) });
    el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
    botonBuscar().click();
    await esperarCarga();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: {
        viaje: 'SOLO_IDA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: iso(dia(4)),
        pasajeros: '2',
      },
      state: ESTADO_BUSQUEDA,
    });
  });

  it('el destino no ofrece el origen; sin origen lista todas las ciudades; un origen sin ruta lo vacía', async () => {
    await abrir();
    const selectores = await TestbedHarnessEnvironment.loader(harness.fixture).getAllHarnesses(
      MatSelectHarness,
    );
    const opciones = async (i: number) => {
      await selectores[i].open();
      const textos = await Promise.all((await selectores[i].getOptions()).map((o) => o.getText()));
      await selectores[i].close();
      return textos;
    };
    expect(await opciones(1)).toEqual(['Cualquier destino', 'Medellín', 'Bogotá']);
    await selectores[0].clickOptions({ text: 'Medellín' });
    expect(await opciones(1)).toEqual(['Cualquier destino', 'Bogotá']);
  });

  it('«Ida y vuelta» no ofrece «Cualquier origen» ni «Cualquier destino»', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    const selectores = await TestbedHarnessEnvironment.loader(harness.fixture).getAllHarnesses(
      MatSelectHarness,
    );
    for (const selector of selectores) {
      await selector.open();
      const textos = await Promise.all((await selector.getOptions()).map((o) => o.getText()));
      await selector.close();
      expect(textos).toEqual(['Medellín', 'Bogotá']);
    }
  });

  it('«Solo ida» completo abre el flujo 1 (modo viaje)', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp().origen.set(ID_BOG);
    comp().destino.set(ID_MED);
    comp().formulario.patchValue({ fecha: dia(2) });
    botonBuscar().click();
    await esperarCarga();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: {
        viaje: 'SOLO_IDA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: iso(dia(2)),
      },
      state: ESTADO_BUSQUEDA,
    });
  });

  it('«Solo ida» solo con origen abre /vuelos con el origen', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp().origen.set(ID_BOG);
    botonBuscar().click();
    await esperarCarga();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: { origen: ID_BOG },
      state: ESTADO_BUSQUEDA,
    });
    expect(el().querySelector('mat-error')).toBeNull();
  });

  it('«Solo ida» solo con fecha y 2 pasajeros abre /vuelos con el mismo día en «desde» y «hasta»', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp().formulario.patchValue({ fecha: dia(3) });
    el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
    botonBuscar().click();
    await esperarCarga();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: { fechaDesde: iso(dia(3)), fechaHasta: iso(dia(3)), pasajeros: '2' },
      state: ESTADO_BUSQUEDA,
    });
  });

  it('«Buscar vuelos» muestra «Buscando…» 500 ms, no navega antes y un segundo clic no navega otra vez', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp().origen.set(ID_BOG);
    comp().destino.set(ID_MED);
    comp().formulario.patchValue({ fecha: dia(2) });
    botonBuscar().click();
    harness.detectChanges();
    expect(botonBuscar().disabled).toBe(true);
    expect(botonBuscar().getAttribute('aria-busy')).toBe('true');
    expect(botonBuscar().textContent).toContain('Buscando…');
    expect(botonBuscar().querySelector('mat-spinner')).not.toBeNull();
    botonBuscar().click();
    expect(navegar).not.toHaveBeenCalled();
    await esperarCarga();
    expect(navegar).toHaveBeenCalledTimes(1);
  });

  it('con errores no hay carga y el foco va al primero', async () => {
    await abrir();
    await elegirModo('Ida y vuelta');
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(botonBuscar().disabled).toBe(false);
    expect(botonBuscar().textContent).toContain('Buscar vuelos');
    expect(document.activeElement?.id).toBe('inicio-origen');
  });

  it('«Solo ida» vacío abre /vuelos sin parámetros y sin errores', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    botonBuscar().click();
    await esperarCarga();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], { queryParams: {}, state: ESTADO_BUSQUEDA });
    expect(el().querySelector('mat-error')).toBeNull();
  });

  it('«Solo ida» con la fecha fuera del rango no navega y muestra el error', async () => {
    await abrir();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp().origen.set(ID_BOG);
    comp().formulario.patchValue({ fecha: new Date(2000, 0, 1) });
    botonBuscar().click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navegar).not.toHaveBeenCalled();
    expect(mensajes()[0]).toContain('Elige una fecha entre hoy y el ');
  });

  it('abierto con los parámetros de «Modificar búsqueda» (ida y vuelta) aparece precargado', async () => {
    await abrir(
      `/?viaje=IDA_Y_VUELTA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${iso(dia(3))}&fechaRegreso=${iso(dia(6))}&pasajeros=2`,
    );
    expect(modoMarcado()).toEqual(['Ida y vuelta']);
    expect(comp().origen()).toBe(ID_BOG);
    expect(comp().destino()).toBe(ID_MED);
    expect(comp().pasajeros()).toBe(2);
    expect(campo('inicio-ida')!.value).toBe(dmy(dia(3)));
    expect(campo('inicio-regreso')!.value).toBe(dmy(dia(6)));

    // Cambiar a «Solo ida» deja una sola fecha (la de ida).
    await elegirModo('Solo ida');
    expect(campo('inicio-ida')).toBeNull();
    expect(campo('inicio-fecha')!.value).toBe(dmy(dia(3)));
  });

  it('abierto con viaje=SOLO_IDA aparece en «Solo ida» con la ruta, la fecha y los pasajeros', async () => {
    await abrir(
      `/?viaje=SOLO_IDA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${iso(dia(3))}&pasajeros=3`,
    );
    expect(modoMarcado()).toEqual(['Solo ida']);
    expect(comp().origen()).toBe(ID_BOG);
    expect(comp().destino()).toBe(ID_MED);
    expect(comp().pasajeros()).toBe(3);
    expect(campo('inicio-fecha')!.value).toBe(dmy(dia(3)));
    expect(campo('inicio-ida')).toBeNull();
    expect(el().querySelector('mat-error')).toBeNull();
    // Cambiar a «Ida y vuelta» pasa la fecha al campo de salida.
    await elegirModo('Ida y vuelta');
    expect(campo('inicio-ida')!.value).toBe(dmy(dia(3)));
  });

  it('un regreso antes de la ida se descarta', async () => {
    await abrir(`/?viaje=IDA_Y_VUELTA&fechaIda=${iso(dia(6))}&fechaRegreso=${iso(dia(3))}`);
    expect(campo('inicio-ida')!.value).toBe(dmy(dia(6)));
    expect(campo('inicio-regreso')!.value).toBe('');
  });

  it('las fechas fuera del horizonte se descartan', async () => {
    const lejana = new Date(max.getFullYear(), max.getMonth(), max.getDate() + 10);
    await abrir(`/?viaje=IDA_Y_VUELTA&fechaIda=${iso(dia(-2))}&fechaRegreso=${iso(lejana)}`);
    expect(campo('inicio-ida')!.value).toBe('');
    expect(campo('inicio-regreso')!.value).toBe('');
  });

  it('sin viaje en la URL el formulario queda en «Solo ida» y vacío', async () => {
    await abrir(`/?origen=${ID_BOG}&fechaIda=${iso(dia(3))}`);
    expect(campo('inicio-fecha')).not.toBeNull();
    expect(comp().origen()).toBe('');
  });
});

describe('Inicio: aviso de recomendaciones', () => {
  const aviso = vi.fn();
  let fixture: ComponentFixture<Inicio>;

  async function crear(rol: 'CLIENTE' | 'ADMINISTRADOR' | 'ROOT' | null, respuesta?: unknown) {
    aviso.mockReset();
    if (respuesta instanceof Error) {
      aviso.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    } else {
      aviso.mockResolvedValue(respuesta ?? { aviso: false });
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: VuelosApiService,
          useValue: {
            destacados: () => Promise.resolve([]),
            ciudades: () => Promise.resolve([]),
          },
        },
        { provide: RecomendacionesApiService, useValue: { aviso } },
      ],
    });
    if (rol !== null) {
      TestBed.inject(SesionService).usuario.set({
        id: 'u1',
        usuario: 'ana.p',
        correo: 'ana@correo.com',
        tipo: rol,
        estado: 'ACTIVO',
        nombres: 'Ana',
        apellidos: 'Pérez',
        imagenPerfil: null,
      });
    }
    fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;

  it('el cliente con aviso ve «¡Tienes recomendaciones nuevas!» bajo el subtítulo y antes del buscador', async () => {
    await crear('CLIENTE', { aviso: true });
    expect(aviso).toHaveBeenCalledTimes(1);
    const bloque = el().querySelector('app-aviso-recomendaciones');
    expect(bloque?.textContent).toContain('¡Tienes recomendaciones nuevas!');
    expect(bloque?.querySelector('a')?.getAttribute('href')).toBe('/recomendaciones');
    expect(
      bloque!.compareDocumentPosition(el().querySelector('form.buscador')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('el cliente sin aviso no ve nada', async () => {
    await crear('CLIENTE', { aviso: false });
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(el().querySelector('app-aviso-recomendaciones')).toBeNull();
  });

  it('si la consulta del aviso falla, no se muestra nada ni se rompe el inicio', async () => {
    await crear('CLIENTE', new Error('x'));
    expect(el().querySelector('app-aviso-recomendaciones')).toBeNull();
    expect(el().querySelector('h1')?.textContent).toContain('Encuentra tu próximo vuelo');
  });

  it.each(['ADMINISTRADOR', 'ROOT', null] as const)('%s no pide el aviso', async (rol) => {
    await crear(rol, { aviso: true });
    expect(aviso).not.toHaveBeenCalled();
    expect(el().querySelector('app-aviso-recomendaciones')).toBeNull();
  });
});
