import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, RouterLink } from '@angular/router';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { ClaseVuelo } from '../../../core/modelos/vuelo';
import { ClasesElegidas, claseDelResumen, ModoResumen, ResumenViaje, Tramo } from './resumen-viaje';

const hora = (fecha: string, h: string, ciudad: string) => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function vuelo(
  codigo: number,
  ida = true,
  promocion: number | null = null,
  cupos: { economica: number; primera: number } = { economica: 20, primera: 5 },
): ResultadoBusqueda {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: ida ? 'Bogotá' : 'Medellín',
    destino: ida ? 'Medellín' : 'Bogotá',
    salida: hora('01/12/2026', '07:00', ida ? 'Bogotá' : 'Medellín'),
    llegada: hora('01/12/2026', '08:05', ida ? 'Medellín' : 'Bogotá'),
    duracionMinutos: 65,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    promocion,
    clases: {
      ECONOMICA: {
        costo: 200000,
        precio: promocion === null ? 200000 : 160000,
        cupos: cupos.economica,
      },
      PRIMERA: {
        costo: 400000,
        precio: promocion === null ? 400000 : 320000,
        cupos: cupos.primera,
      },
    },
  };
}

describe('ResumenViaje (B6, HU-15 R1)', () => {
  let fixture: ComponentFixture<ResumenViaje>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const boton = (nombre: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${nombre}"]`);
  const botonConTexto = (t: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(t),
    );
  const accionesDeVuelo = () =>
    Array.from(el().querySelectorAll('.vuelo button')).map((b) => b.getAttribute('aria-label'));
  const detalles = () =>
    Array.from(el().querySelectorAll('a.vuelo__detalle')).map((a) => a.getAttribute('aria-label'));
  const radios = (tramo: Tramo) =>
    Array.from(el().querySelectorAll<HTMLInputElement>(`input[name="clase-${tramo}"]`));
  const radioElegido = (tramo: Tramo) => radios(tramo).findIndex((r) => r.checked);

  const salidas = { vuelo: 0, ida: 0, regreso: 0, agregar: 0 };
  const clases: { tramo: Tramo; clase: ClaseVuelo }[] = [];
  const reservas: ClasesElegidas[] = [];
  const carritos: ClasesElegidas[] = [];

  async function crear(
    opciones: {
      ida?: ResultadoBusqueda;
      vuelta?: ResultadoBusqueda | null;
      pasajeros?: number;
      modo?: ModoResumen;
      claseIda?: ClaseVuelo | null;
      claseVuelta?: ClaseVuelo | null;
      filtroClaseIda?: ClaseVuelo | null;
      filtroClaseVuelta?: ClaseVuelo | null;
      menorDeEdad?: boolean;
      error?: string | null;
      procesando?: boolean;
      agregando?: boolean;
      agregados?: number | null;
      errorCarrito?: { titulo: string; mensaje: string } | null;
    } = {},
  ): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ResumenViaje);
    const entradas: Record<string, unknown> = {
      ida: opciones.ida ?? vuelo(101),
      vuelta: opciones.vuelta ?? null,
      pasajeros: opciones.pasajeros ?? 2,
      modo: opciones.modo ?? 'SOLO_IDA',
      claseIda: opciones.claseIda ?? null,
      claseVuelta: opciones.claseVuelta ?? null,
      filtroClaseIda: opciones.filtroClaseIda ?? null,
      filtroClaseVuelta: opciones.filtroClaseVuelta ?? null,
      menorDeEdad: opciones.menorDeEdad ?? false,
      error: opciones.error ?? null,
      procesando: opciones.procesando ?? false,
      agregando: opciones.agregando ?? false,
      agregados: opciones.agregados ?? null,
      errorCarrito: opciones.errorCarrito ?? null,
    };
    for (const [nombre, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    const c = fixture.componentInstance;
    c.cambiarVuelo.subscribe(() => salidas.vuelo++);
    c.cambiarIda.subscribe(() => salidas.ida++);
    c.cambiarRegreso.subscribe(() => salidas.regreso++);
    c.agregarRegreso.subscribe(() => salidas.agregar++);
    c.cambiarClase.subscribe((x) => clases.push(x));
    c.reservar.subscribe((x) => reservas.push(x));
    c.agregarAlCarrito.subscribe((x) => carritos.push(x));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    salidas.vuelo = salidas.ida = salidas.regreso = salidas.agregar = 0;
    clases.length = 0;
    reservas.length = 0;
    carritos.length = 0;
  });

  describe('acciones de cada vuelo (U15, clarificación 3 de la 014)', () => {
    it('solo ida (flujo 1): una tarjeta con «Cambiar vuelo» y «Ver detalle»', async () => {
      await crear({ modo: 'SOLO_IDA' });
      expect(el().querySelectorAll('.vuelo').length).toBe(1);
      expect(texto()).toContain('Vuelo de ida');
      expect(texto()).toContain('Vuelo 101');
      expect(accionesDeVuelo()).toEqual(['Cambiar vuelo: vuelo 101']);
      expect(detalles()).toEqual(['Ver detalle del vuelo 101']);
      expect(texto()).not.toContain('Agregar regreso');
      expect(texto()).not.toContain('Cambiar ida');
      boton('Cambiar vuelo: vuelo 101')!.click();
      expect(salidas).toEqual({ vuelo: 1, ida: 0, regreso: 0, agregar: 0 });
    });

    it('flujo 2 con un vuelo: «Cambiar ida», «Agregar regreso» y «Ver detalle»', async () => {
      await crear({ modo: 'IDA_ABIERTA', pasajeros: 1 });
      expect(accionesDeVuelo()).toEqual(['Cambiar ida: vuelo 101', 'Agregar regreso: vuelo 101']);
      expect(detalles()).toEqual(['Ver detalle del vuelo 101']);
      boton('Cambiar ida: vuelo 101')!.click();
      boton('Agregar regreso: vuelo 101')!.click();
      expect(salidas).toEqual({ vuelo: 0, ida: 1, regreso: 0, agregar: 1 });
    });

    it('«Agregar regreso» lleva la clase que lo ensancha en móvil', async () => {
      await crear({ modo: 'IDA_ABIERTA', pasajeros: 1 });
      expect(boton('Agregar regreso: vuelo 101')!.classList).toContain('vuelo__agregar');
    });

    it('dos vuelos: «Cambiar ida» y «Cambiar regreso», y a cada uno su «Ver detalle»', async () => {
      await crear({ vuelta: vuelo(202, false), modo: 'IDA_ABIERTA' });
      expect(el().querySelectorAll('.vuelo').length).toBe(2);
      expect(texto()).toContain('Vuelo de regreso');
      expect(accionesDeVuelo()).toEqual(['Cambiar ida: vuelo 101', 'Cambiar regreso: vuelo 202']);
      expect(detalles()).toEqual(['Ver detalle del vuelo 101', 'Ver detalle del vuelo 202']);
      boton('Cambiar ida: vuelo 101')!.click();
      boton('Cambiar regreso: vuelo 202')!.click();
      expect(salidas).toEqual({ vuelo: 0, ida: 1, regreso: 1, agregar: 0 });
    });

    it('con dos vuelos el modo del flujo 1 da las mismas acciones', async () => {
      await crear({ vuelta: vuelo(202, false), modo: 'SOLO_IDA' });
      expect(accionesDeVuelo()).toEqual(['Cambiar ida: vuelo 101', 'Cambiar regreso: vuelo 202']);
    });

    it('«Ver detalle» pasa en el estado la URL que muestra el padre (U14)', async () => {
      await crear();
      fixture.componentRef.setInput('volverA', '/vuelos?viaje=SOLO_IDA&ida=101');
      fixture.detectChanges();
      const enlace = fixture.debugElement.query(By.css('a.vuelo__detalle'));
      expect(enlace.injector.get(RouterLink).state).toEqual({
        volverA: '/vuelos?viaje=SOLO_IDA&ida=101',
      });
    });
  });

  describe('R1.1: clase, subtotal y panel «Tu viaje»', () => {
    it('Económica viene elegida; muestra las dos clases con su precio y cupos; «Reservar» y su explicación', async () => {
      await crear({ pasajeros: 2 });
      expect(radios('ida').length).toBe(2);
      expect(radioElegido('ida')).toBe(0);
      expect(texto()).toContain('Clase');
      expect(texto()).toContain('Económica');
      expect(texto()).toContain('Primera clase');
      expect(texto()).toContain('por tiquete · 20 cupos disponibles');
      expect(texto()).toContain('por tiquete · 5 cupos disponibles');
      expect(texto(el().querySelector('.vuelo__subtotal')!)).toContain('Subtotal del vuelo');
      expect(texto(el().querySelector('.vuelo__subtotal')!)).toContain('2 pasajeros × $200.000');
      expect(texto(el().querySelector('.vuelo__subtotal')!)).toContain('$400.000');
      const panel = texto(el().querySelector('app-panel-tu-viaje')!);
      expect(panel).toContain('Tu viaje');
      expect(panel).toContain('Vuelo de ida · 101');
      expect(panel).toContain('Bogotá → Medellín · Económica');
      expect(panel).toContain('2 pasajeros × $200.000');
      expect(panel).toContain('Total$400.000');
      expect(botonConTexto('Reservar')).toBeTruthy();
    });

    it('C1.1: «Reservar» sin texto debajo y «Agregar al carrito» (secundario) con su texto', async () => {
      await crear();
      const reservar = botonConTexto('Reservar')!;
      const agregar = botonConTexto('Agregar al carrito')!;
      expect(agregar).toBeTruthy();
      expect(agregar.classList).toContain('mat-mdc-outlined-button');
      expect(reservar.classList).toContain('mat-mdc-unelevated-button');
      expect(reservar.compareDocumentPosition(agregar)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain(
        'Guarda este viaje en tu carrito. No guarda cupos ni congela el precio.',
      );
      expect(texto()).not.toContain('pagar de una vez');
      expect(texto()).not.toMatch(/retien|retene/i);
    });

    it('con promoción cada clase muestra el original tachado, el porcentaje y el precio final', async () => {
      await crear({ ida: vuelo(101, true, 20) });
      expect(el().querySelectorAll('.vuelo s').length).toBe(2);
      expect(texto(el().querySelector('.promo')!)).toContain('-20 %');
      expect(texto()).toContain('$160.000');
      expect(texto()).toContain('$320.000');
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Total$320.000');
    });

    it('la duración y las horas con su zona se muestran', async () => {
      await crear();
      const t = texto(el().querySelector('.vuelo__horas')!);
      expect(t).toContain('Salida · 01/12/2026');
      expect(t).toContain('07:00 · Bogotá, UTC-5');
      expect(t).toContain('1 h 05 min');
      expect(t).toContain('Llegada · 01/12/2026');
      expect(t).toContain('08:05 · Medellín, UTC-5');
    });

    it('un pasajero lo dice en singular', async () => {
      await crear({ pasajeros: 1 });
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('1 pasajero × $200.000');
    });
  });

  describe('R1.2: clase inicial', () => {
    it('con el filtro PRIMERA viene elegida Primera clase', async () => {
      await crear({ filtroClaseIda: 'PRIMERA' });
      expect(radioElegido('ida')).toBe(1);
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Primera clase');
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Total$800.000');
    });

    it('con 1 cupo en económica y 3 pasajeros viene elegida Primera y Económica queda deshabilitada', async () => {
      await crear({
        pasajeros: 3,
        ida: vuelo(101, true, null, { economica: 1, primera: 5 }),
      });
      expect(radioElegido('ida')).toBe(1);
      expect(radios('ida')[0].disabled).toBe(true);
      expect(texto()).toContain('Sin cupos suficientes para 3 pasajeros (1 cupo)');
    });

    it('la clase de la URL manda si alcanza', async () => {
      await crear({ claseIda: 'PRIMERA' });
      expect(radioElegido('ida')).toBe(1);
    });

    it('si la clase de la URL ya no alcanza, se usa la inicial', async () => {
      await crear({
        claseIda: 'PRIMERA',
        pasajeros: 3,
        ida: vuelo(101, true, null, { economica: 20, primera: 2 }),
      });
      expect(radioElegido('ida')).toBe(0);
    });

    it('claseDelResumen: tabla de casos', () => {
      const v = vuelo(1, true, null, { economica: 1, primera: 10 });
      expect(claseDelResumen(v, null, null, 1)).toBe('ECONOMICA');
      expect(claseDelResumen(v, null, null, 3)).toBe('PRIMERA');
      expect(claseDelResumen(v, 'ECONOMICA', 'PRIMERA', 3)).toBe('PRIMERA');
      expect(claseDelResumen(v, 'PRIMERA', null, 3)).toBe('PRIMERA');
      expect(claseDelResumen(v, null, 'PRIMERA', 1)).toBe('PRIMERA');
    });
  });

  describe('R1.3: ida y vuelta con clases distintas', () => {
    it('cada vuelo tiene su clase, el total suma los dos subtotales y una clase sin cupos queda deshabilitada', async () => {
      await crear({
        pasajeros: 3,
        ida: vuelo(1056, true, null, { economica: 85, primera: 0 }),
        vuelta: vuelo(1055, false, null, { economica: 42, primera: 6 }),
        claseVuelta: 'PRIMERA',
      });
      expect(radioElegido('ida')).toBe(0);
      expect(radioElegido('vuelta')).toBe(1);
      expect(radios('ida')[1].disabled).toBe(true);
      expect(texto()).toContain('Sin cupos suficientes para 3 pasajeros (0 cupos)');
      const subtotales = Array.from(el().querySelectorAll('.vuelo__subtotal-valor')).map((s) =>
        texto(s).trim(),
      );
      expect(subtotales).toEqual(['$600.000', '$1.200.000']);
      const panel = texto(el().querySelector('app-panel-tu-viaje')!);
      expect(panel).toContain('Vuelo de ida · 1056');
      expect(panel).toContain('Vuelo de regreso · 1055');
      expect(panel).toContain('Medellín → Bogotá · Primera clase');
      expect(panel).toContain('Total$1.800.000');
      expect(panel).toContain('Aplica a los dos vuelos del resumen.');
    });

    it('cambiar la clase de un vuelo avisa con su tramo', async () => {
      await crear({ vuelta: vuelo(202, false) });
      radios('vuelta')[1].click();
      radios('ida')[1].click();
      expect(clases).toEqual([
        { tramo: 'vuelta', clase: 'PRIMERA' },
        { tramo: 'ida', clase: 'PRIMERA' },
      ]);
    });
  });

  describe('«Reservar»', () => {
    it('avisa con las clases elegidas de cada vuelo', async () => {
      await crear({ vuelta: vuelo(202, false), claseIda: 'PRIMERA', claseVuelta: 'ECONOMICA' });
      botonConTexto('Reservar')!.click();
      expect(reservas).toEqual([{ ida: 'PRIMERA', vuelta: 'ECONOMICA' }]);
    });

    it('con un solo vuelo la clase del regreso es null', async () => {
      await crear();
      botonConTexto('Reservar')!.click();
      expect(reservas).toEqual([{ ida: 'ECONOMICA', vuelta: null }]);
    });

    it('mientras procesa queda deshabilitado, con «aria-busy» y el texto «Comprobando…»', async () => {
      await crear({ procesando: true });
      const b = botonConTexto('Comprobando…')!;
      expect(b.disabled).toBe(true);
      expect(b.getAttribute('aria-busy')).toBe('true');
      expect(b.querySelector('mat-spinner')).not.toBeNull();
    });

    it('el error de la comprobación sale sobre el panel como alerta', async () => {
      await crear({ error: 'Superas el límite de 5 tiquetes. Solo puedes reservar 2 más.' });
      const aviso = el().querySelector('.resumen-viaje__error')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(texto(aviso)).toContain('Superas el límite de 5 tiquetes');
      expect(aviso.compareDocumentPosition(el().querySelector('app-panel-tu-viaje')!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
  });

  describe('«Agregar al carrito» (C1)', () => {
    it('avisa con las clases elegidas de cada vuelo', async () => {
      await crear({ vuelta: vuelo(202, false), claseIda: 'PRIMERA', claseVuelta: 'ECONOMICA' });
      botonConTexto('Agregar al carrito')!.click();
      expect(carritos).toEqual([{ ida: 'PRIMERA', vuelta: 'ECONOMICA' }]);
      expect(reservas).toEqual([]);
    });

    it('mientras agrega queda deshabilitado, con «aria-busy» y «Agregando…»', async () => {
      await crear({ agregando: true });
      const b = botonConTexto('Agregando…')!;
      expect(b.disabled).toBe(true);
      expect(b.getAttribute('aria-busy')).toBe('true');
      expect(b.querySelector('mat-spinner')).not.toBeNull();
    });

    it('C1.2: el éxito dice cuántos vuelos se agregaron y ofrece «Ir al carrito» (HU15-V5)', async () => {
      await crear({ vuelta: vuelo(202, false), agregados: 2 });
      const aviso = el().querySelector('.resumen-viaje__carrito')!;
      expect(aviso.getAttribute('role')).toBe('status');
      expect(texto(aviso)).toContain('Agregamos 2 vuelos a tu carrito.');
      expect(texto(aviso)).toContain('no guardan cupos ni congelan el precio');
      const enlace = Array.from(aviso.querySelectorAll('a')).find((a) =>
        a.textContent?.includes('Ir al carrito'),
      );
      expect(enlace?.getAttribute('href')).toBe('/carrito');
    });

    it('con un solo vuelo el éxito dice «1 vuelo»', async () => {
      await crear({ agregados: 1 });
      expect(texto(el().querySelector('.resumen-viaje__carrito')!)).toContain(
        'Agregamos 1 vuelo a tu carrito.',
      );
    });

    it('C1.3: el error sale como alerta con su título y el mensaje del servidor (HU15-V6)', async () => {
      await crear({
        errorCarrito: {
          titulo: 'Este viaje ya está en tu carrito.',
          mensaje:
            'El vuelo 101 (Bogotá → Medellín) ya está en tu carrito. No se agregó ningún vuelo de este viaje.',
        },
      });
      const aviso = el().querySelector('.resumen-viaje__carrito')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(texto(aviso)).toContain('Este viaje ya está en tu carrito.');
      expect(texto(aviso)).toContain('No se agregó ningún vuelo de este viaje.');
    });

    it('sin resultado no hay avisos del carrito', async () => {
      await crear();
      expect(el().querySelector('.resumen-viaje__carrito')).toBeNull();
    });
  });

  describe('R1.5: cliente menor de edad (J5, O4)', () => {
    it('sin «Reservar» y con el aviso; sí «Agregar al carrito»', async () => {
      await crear({ menorDeEdad: true });
      expect(botonConTexto('Reservar')).toBeUndefined();
      const panel = texto(el().querySelector('app-panel-tu-viaje')!);
      expect(panel).toContain(
        'No puedes reservar con esta cuenta. Para reservar debes ser mayor de edad. Puedes seguir consultando vuelos.',
      );
      expect(botonConTexto('Agregar al carrito')).toBeTruthy();
      expect(panel).toContain('Total$400.000');
    });
  });
});
