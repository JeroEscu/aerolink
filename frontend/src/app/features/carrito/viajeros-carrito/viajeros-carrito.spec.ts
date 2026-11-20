import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormArray } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { ContinuacionCarrito, VueloContinuacion } from '../../../core/modelos/carrito';
import { ViajeroEntrada } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { PerfilApiService } from '../../perfil/perfil-api.service';
import { GrupoViajero, ponerViajero } from '../../reservar/validadores-viajero';
import { RecorridoCarritoService } from '../recorrido-carrito.service';
import { ViajerosCarrito } from './viajeros-carrito';

const hora = (h: string, ciudad: string) => ({
  instante: '2026-11-21T12:00:00.000Z',
  fecha: '23/11/2026',
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function vuelo(
  codigo: number,
  idItem: string,
  origen: string,
  destino: string,
  pasajeros: number,
): VueloContinuacion {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen,
    destino,
    salida: hora('07:30', origen),
    llegada: hora('08:35', destino),
    duracionMinutos: 65,
    clase: 'ECONOMICA',
    precioTiquete: '165000',
    porcentajeDescuento: 0,
    subtotal: String(165000 * pasajeros),
    vencimientoEstimado: '2026-11-24T14:41:00.000Z',
    idItem,
    pasajeros,
  };
}

const COT: ContinuacionCarrito = {
  vuelos: [
    vuelo(1056, 'i1', 'Bogotá', 'Medellín', 2),
    vuelo(1055, 'i2', 'Medellín', 'Bogotá', 2),
    vuelo(1001, 'i3', 'Pereira', 'Bogotá', 1),
  ],
  total: '825000',
};

const viajero = (n: number, parcial: Partial<ViajeroEntrada> = {}): ViajeroEntrada => ({
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: `10882547${60 + n}`,
  nombres: n === 1 ? 'Camila' : 'Julián',
  apellidos: 'Restrepo Gil',
  fechaNacimiento: '1990-05-04',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'camila@example.test',
  nombreContacto: 'Julián Restrepo',
  telefonoContacto: '3109876543',
  ...parcial,
});

@Component({ template: '' })
class Vacia {}

// El formulario de viajeros (calendario, listas) tarda en montarse la primera vez: con la máquina
// cargada pasa de los 5 s por defecto.
vi.setConfig({ testTimeout: 20_000 });

describe('ViajerosCarrito (HU-17, C3)', () => {
  const validarViajeros = vi.fn();
  const obtenerPerfil = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const bloques = () => Array.from(el().querySelectorAll('app-bloque-viajero'));
  const boton = (t: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(t),
    );
  const lista = () =>
    (
      harness.routeDebugElement!.componentInstance as unknown as {
        viajeros: () => FormArray<GrupoViajero>;
      }
    ).viajeros();
  const recorrido = () => TestBed.inject(RecorridoCarritoService);

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(url: string, conServicio = true): Promise<void> {
    if (conServicio) {
      recorrido().iniciar(COT);
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await asentar();
  }

  function llenar(): void {
    lista().controls.forEach((g, i) => ponerViajero(g, viajero(i + 1)));
  }

  beforeEach(() => {
    validarViajeros.mockReset();
    obtenerPerfil.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'carrito', component: Vacia },
          { path: 'carrito/viajeros', component: ViajerosCarrito },
          { path: 'carrito/confirmar', component: Vacia },
        ]),
        { provide: ReservasApiService, useValue: { validarViajeros } },
        { provide: PerfilApiService, useValue: { obtener: obtenerPerfil } },
      ],
    });
  });

  it('C3.1: «Vuelo 1 de 3», el título con el código y la ruta, los bloques y «Usar mis datos» solo en el primero', async () => {
    await abrir('/carrito/viajeros?paso=1');
    expect(texto(el().querySelector('.avance__texto')!)).toBe('Vuelo 1 de 3');
    expect(el().querySelectorAll('.avance__segmento').length).toBe(3);
    expect(el().querySelectorAll('.avance__segmento--hecho').length).toBe(1);
    expect(texto(el().querySelector('h1')!)).toBe('Viajeros vuelo 1056 · Bogotá → Medellín');
    expect(texto()).toContain(
      'Ingresa los viajeros de este vuelo. Después seguirás con el vuelo 1055.',
    );
    expect(bloques().length).toBe(2);
    expect(texto(bloques()[0])).toContain('Usar mis datos');
    expect(texto(bloques()[1])).not.toContain('Usar mis datos');
    expect(texto()).toContain(
      'Al continuar, declaras que estás autorizado para registrar los datos de los demás viajeros.',
    );
  });

  it('«Tu selección» lista los vuelos con «Ahora» en el actual y el total', async () => {
    recorrido().iniciar(COT);
    recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
    await abrir('/carrito/viajeros?paso=2', false);
    const panel = el().querySelector('app-panel-tu-viaje')!;
    expect(texto(panel)).toContain('Tu selección');
    expect(texto(panel)).toContain('3 vuelos · 5 tiquetes');
    const filas = Array.from(panel.querySelectorAll('li'));
    expect(texto(filas[0])).not.toContain('Ahora');
    expect(texto(filas[1])).toContain('Vuelo 1055');
    expect(texto(filas[1])).toContain('Ahora');
    expect(texto(panel)).toContain('Total$ 825.000');
  });

  it('el botón de volver dice «Volver al carrito» en el paso 1 y «Volver al vuelo NNNN» después', async () => {
    await abrir('/carrito/viajeros?paso=1');
    expect(boton('Volver al carrito')).toBeTruthy();
    recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
    await harness.navigateByUrl('/carrito/viajeros?paso=2');
    await asentar();
    expect(boton('Volver al vuelo 1056')).toBeTruthy();
    expect(boton('Volver al carrito')).toBeUndefined();
  });

  it('el último paso dice que es el último', async () => {
    recorrido().iniciar(COT);
    recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
    recorrido().guardarViajeros('i2', [viajero(1), viajero(2)]);
    await abrir('/carrito/viajeros?paso=3', false);
    expect(texto()).toContain('Es el último; después revisarás todo.');
    expect(bloques().length).toBe(1);
  });

  it('C3.7: sin recorrido en memoria (recarga) vuelve al carrito', async () => {
    await abrir('/carrito/viajeros?paso=1', false);
    expect(TestBed.inject(Router).url).toBe('/carrito');
    expect(validarViajeros).not.toHaveBeenCalled();
  });

  it.each([
    '/carrito/viajeros',
    '/carrito/viajeros?paso=0',
    '/carrito/viajeros?paso=4',
    '/carrito/viajeros?paso=x',
  ])('un paso inválido (%s) vuelve al carrito', async (url) => {
    await abrir(url);
    expect(TestBed.inject(Router).url).toBe('/carrito');
  });

  it('no se puede saltar a un vuelo sin haber diligenciado los anteriores', async () => {
    await abrir('/carrito/viajeros?paso=3');
    expect(TestBed.inject(Router).url).toBe('/carrito/viajeros?paso=1');
  });

  describe('C3.2: «Usar los mismos viajeros del vuelo NNNN» (N2)', () => {
    it('con la misma cantidad copia los datos y muestra la insignia', async () => {
      recorrido().iniciar(COT);
      recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
      await abrir('/carrito/viajeros?paso=2', false);
      expect(boton('Usar los mismos viajeros del vuelo 1056')).toBeTruthy();
      expect(el().querySelector('.mismos__insignia')).toBeNull();
      boton('Usar los mismos viajeros del vuelo 1056')!.click();
      await asentar();
      expect(lista().at(0).controls.documento.value).toBe('1088254761');
      expect(lista().at(1).controls.nombres.value).toBe('Julián');
      expect(texto(el().querySelector('.mismos__insignia')!)).toContain(
        'Datos copiados del vuelo 1056',
      );
    });

    it('editar un dato después de copiar quita la insignia', async () => {
      recorrido().iniciar(COT);
      recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
      await abrir('/carrito/viajeros?paso=2', false);
      boton('Usar los mismos viajeros del vuelo 1056')!.click();
      await asentar();
      lista().at(0).controls.nombres.setValue('Otra');
      await asentar();
      expect(el().querySelector('.mismos__insignia')).toBeNull();
    });

    it('con una cantidad distinta de pasajeros el botón no aparece', async () => {
      recorrido().iniciar(COT);
      recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
      recorrido().guardarViajeros('i2', [viajero(1), viajero(2)]);
      await abrir('/carrito/viajeros?paso=3', false);
      expect(boton('Usar los mismos viajeros')).toBeUndefined();
    });

    it('el vuelo 1 nunca lo ofrece', async () => {
      await abrir('/carrito/viajeros?paso=1');
      expect(boton('Usar los mismos viajeros')).toBeUndefined();
    });
  });

  describe('«Usar mis datos»', () => {
    it('llena el viajero 1 con el perfil', async () => {
      obtenerPerfil.mockResolvedValue({
        tipoDocumento: 'CEDULA_CIUDADANIA',
        dni: '1088254763',
        nombres: 'Camila',
        apellidos: 'Restrepo Gil',
        fechaNacimiento: '1996-03-14',
        genero: 'FEMENINO',
        correo: 'camila@example.test',
      });
      await abrir('/carrito/viajeros?paso=1');
      boton('Usar mis datos')!.click();
      await asentar();
      expect(lista().at(0).controls.documento.value).toBe('1088254763');
      expect(lista().at(1).controls.documento.value).toBe('');
    });
  });

  describe('«Continuar»', () => {
    it('C3.3: con campos vacíos marca los errores y no llama al servidor', async () => {
      await abrir('/carrito/viajeros?paso=1');
      boton('Continuar')!.click();
      await asentar();
      expect(validarViajeros).not.toHaveBeenCalled();
      expect(el().querySelectorAll('mat-error').length).toBeGreaterThan(10);
    });

    it('valida con la ruta de la 017 (solo el vuelo actual), guarda y pasa al paso siguiente', async () => {
      validarViajeros.mockResolvedValue(undefined);
      await abrir('/carrito/viajeros?paso=1');
      llenar();
      boton('Continuar')!.click();
      await asentar();
      expect(validarViajeros).toHaveBeenCalledWith([1056], [viajero(1), viajero(2)]);
      expect(recorrido().viajerosDe('i1')).toEqual([viajero(1), viajero(2)]);
      expect(TestBed.inject(Router).url).toBe('/carrito/viajeros?paso=2');
      expect(texto(el().querySelector('h1')!)).toBe('Viajeros vuelo 1055 · Medellín → Bogotá');
    });

    it('en el último vuelo pasa al paso final', async () => {
      validarViajeros.mockResolvedValue(undefined);
      recorrido().iniciar(COT);
      recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
      recorrido().guardarViajeros('i2', [viajero(1), viajero(2)]);
      await abrir('/carrito/viajeros?paso=3', false);
      llenar();
      boton('Continuar')!.click();
      await asentar();
      expect(validarViajeros).toHaveBeenCalledWith([1001], [viajero(1)]);
      expect(TestBed.inject(Router).url).toBe('/carrito/confirmar');
    });

    it('C3.3: un documento con tiquete activo (J4) se marca en su campo y no avanza', async () => {
      validarViajeros.mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: {
            codigo: 'REGLAS_VIAJEROS',
            mensaje: 'Un viajero ya tiene tiquete.',
            errores: [
              {
                campo: 'viajeros.1.documento',
                mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
              },
            ],
          },
        }),
      );
      await abrir('/carrito/viajeros?paso=1');
      llenar();
      boton('Continuar')!.click();
      await asentar();
      expect(texto(bloques()[1])).toContain('Este documento ya tiene un tiquete en este vuelo.');
      expect(TestBed.inject(Router).url).toBe('/carrito/viajeros?paso=1');
      expect(recorrido().viajerosDe('i1')).toBeNull();
    });

    it('C3.3: la falta de un adulto sale como aviso de Error sobre los botones', async () => {
      validarViajeros.mockRejectedValue(
        new HttpErrorResponse({
          status: 400,
          error: { codigo: 'REGLAS_VIAJEROS', mensaje: 'Debe haber al menos un viajero adulto.' },
        }),
      );
      await abrir('/carrito/viajeros?paso=1');
      llenar();
      boton('Continuar')!.click();
      await asentar();
      const aviso = el().querySelector('.reservar__reglas')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(texto(aviso)).toContain('Debe haber al menos un viajero adulto.');
    });

    it('mientras comprueba queda deshabilitado y no se envía dos veces', async () => {
      let resolver!: () => void;
      validarViajeros.mockReturnValue(new Promise<void>((r) => (resolver = r)));
      await abrir('/carrito/viajeros?paso=1');
      llenar();
      boton('Continuar')!.click();
      await asentar();
      const b = boton('Comprobando…')!;
      expect(b.disabled).toBe(true);
      expect(b.getAttribute('aria-busy')).toBe('true');
      resolver();
      await asentar();
      expect(validarViajeros).toHaveBeenCalledTimes(1);
    });
  });

  it('volver desde el paso 2 regresa al vuelo anterior con sus datos', async () => {
    recorrido().iniciar(COT);
    recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
    await abrir('/carrito/viajeros?paso=2', false);
    boton('Volver al vuelo 1056')!.click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/carrito/viajeros?paso=1');
    expect(lista().at(0).controls.documento.value).toBe('1088254761');
  });

  it('«Volver al carrito» (paso 1) lleva a /carrito sin guardar nada', async () => {
    await abrir('/carrito/viajeros?paso=1');
    llenar();
    boton('Volver al carrito')!.click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/carrito');
    expect(recorrido().viajerosDe('i1')).toBeNull();
  });

  it('los errores de reglas que dejó el paso final aparecen en su campo', async () => {
    recorrido().iniciar(COT);
    recorrido().guardarViajeros('i1', [viajero(1), viajero(2)]);
    recorrido().erroresPendientes.set([
      {
        idItem: 'i1',
        campo: 'viajeros.1.documento',
        mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
      },
    ]);
    await abrir('/carrito/viajeros?paso=1', false);
    expect(texto(bloques()[1])).toContain('Este documento ya tiene un tiquete en este vuelo.');
    expect(recorrido().erroresPendientes()).toEqual([]);
  });
});
