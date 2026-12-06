import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormArray } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { Cotizacion, ViajeroEntrada, VueloCotizado } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { PerfilApiService } from '../../perfil/perfil-api.service';
import { RecorridoReservaService } from '../recorrido-reserva.service';
import { GrupoViajero, ponerViajero } from '../validadores-viajero';
import { ViajerosReserva } from './viajeros-reserva';

const hora = (h: string, ciudad: string) => ({
  instante: '2026-11-21T12:00:00.000Z',
  fecha: '21/11/2026',
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function vuelo(
  codigo: number,
  origen: string,
  destino: string,
  parcial: Partial<VueloCotizado> = {},
): VueloCotizado {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen,
    destino,
    salida: hora('08:10', origen),
    llegada: hora('09:05', destino),
    duracionMinutos: 55,
    clase: 'ECONOMICA',
    precioTiquete: '210000',
    porcentajeDescuento: 0,
    subtotal: '420000',
    vencimientoEstimado: '2026-11-20T14:41:00.000Z',
    ...parcial,
  };
}

const COT_SOLO: Cotizacion = { vuelos: [vuelo(1001, 'Pereira', 'Bogotá')], total: '420000' };
const COT_IDA_VUELTA: Cotizacion = {
  vuelos: [
    vuelo(1056, 'Bogotá', 'Medellín', { subtotal: '420000' }),
    vuelo(1055, 'Medellín', 'Bogotá', {
      clase: 'PRIMERA',
      precioTiquete: '350000',
      subtotal: '700000',
    }),
  ],
  total: '1120000',
};

const viajero = (n: number, parcial: Partial<ViajeroEntrada> = {}): ViajeroEntrada => ({
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: `10882547${60 + n}`,
  nombres: n === 1 ? 'Camila' : 'Julian',
  apellidos: 'Restrepo Gil',
  fechaNacimiento: '1990-05-04',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'camila@example.test',
  nombreContacto: 'Julián Restrepo',
  telefonoContacto: '3109876543',
  ...parcial,
});

const VOLVER = '/vuelos?viaje=SOLO_IDA&ida=1001';
const URL_SOLO = `/reservar/viajeros?ida=1001&claseIda=ECONOMICA&pasajeros=2&volver=${encodeURIComponent(VOLVER)}`;
const URL_IDA_VUELTA =
  '/reservar/viajeros?ida=1056&claseIda=ECONOMICA&vuelta=1055&claseVuelta=PRIMERA&pasajeros=2' +
  `&volver=${encodeURIComponent('/vuelos?viaje=IDA_Y_VUELTA')}`;

@Component({ template: '' })
class Vacia {}

describe('ViajerosReserva (HU-15, R2)', () => {
  const cotizar = vi.fn();
  const validarViajeros = vi.fn();
  const obtenerPerfil = vi.fn();
  let harness: RouterTestingHarness;
  let navegar: ReturnType<typeof vi.spyOn>;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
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

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(url: string, conServicio: Cotizacion | null = null): Promise<void> {
    const recorrido = TestBed.inject(RecorridoReservaService);
    if (conServicio !== null) {
      const params = new URL(url, 'http://x').searchParams;
      recorrido.iniciar(
        {
          pasajeros: Number(params.get('pasajeros')),
          vuelos: conServicio.vuelos.map((v) => ({ codigo: v.codigo, clase: v.clase })),
          volver: params.get('volver')!,
        },
        conServicio,
      );
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await asentar();
  }

  function llenar(): void {
    const l = lista();
    l.controls.forEach((g, i) =>
      ponerViajero(g, viajero(i + 1, i === 1 ? { documento: '1088254770' } : {})),
    );
  }

  beforeEach(() => {
    cotizar.mockReset();
    validarViajeros.mockReset();
    obtenerPerfil.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'vuelos', component: Vacia },
          { path: 'reservar/viajeros', component: ViajerosReserva },
          { path: 'reservar/confirmar', component: Vacia },
        ]),
        { provide: ReservasApiService, useValue: { cotizar, validarViajeros } },
        { provide: PerfilApiService, useValue: { obtener: obtenerPerfil } },
      ],
    });
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
  });

  it('R2.1: un bloque por pasajero, «Usar mis datos» solo en el primero, aviso y botones', async () => {
    await abrir(URL_SOLO, COT_SOLO);
    expect(texto(el().querySelector('h1')!)).toBe('Viajeros vuelo 1001 · Pereira → Bogotá');
    expect(bloques().length).toBe(2);
    expect(texto(bloques()[0])).toContain('Viajero 1');
    expect(texto(bloques()[1])).toContain('Viajero 2');
    expect(texto(bloques()[0])).toContain('Usar mis datos');
    expect(texto(bloques()[1])).not.toContain('Usar mis datos');
    // Los 10 campos de cada bloque
    for (const b of bloques()) {
      for (const etiqueta of [
        'Tipo de documento',
        'Número de documento',
        'Nombres',
        'Apellidos',
        'Fecha de nacimiento',
        'Género',
        'Teléfono',
        'Correo electrónico',
        'Nombre del contacto',
        'Teléfono del contacto',
      ]) {
        expect(texto(b)).toContain(etiqueta);
      }
      expect(texto(b)).toContain('Contacto en caso de emergencia');
    }
    expect(texto()).toContain(
      'Al continuar, declaras que estás autorizado para registrar los datos de los demás viajeros.',
    );
    expect(el().querySelector('input[type="checkbox"]')).toBeNull();
    expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Total$420.000');
    expect(boton('Volver al resumen')).toBeTruthy();
    expect(boton('Continuar')).toBeTruthy();
    expect(cotizar).not.toHaveBeenCalled();
  });

  it('R2.2: con ida y vuelta el título nombra los dos vuelos y los viajeros se piden una vez', async () => {
    await abrir(URL_IDA_VUELTA, COT_IDA_VUELTA);
    expect(texto(el().querySelector('h1')!)).toBe(
      'Viajeros vuelos 1056 · Bogotá → Medellín y 1055 · Medellín → Bogotá',
    );
    expect(bloques().length).toBe(2);
    const filas = Array.from(el().querySelectorAll('app-panel-tu-viaje li'));
    expect(filas.length).toBe(2);
    expect(texto(filas[1])).toContain('Vuelo de regreso · 1055');
    expect(texto(filas[1])).toContain('Primera clase');
  });

  it('R2.8: al recargar (servicio vacío) vuelve a cotizar con la URL y el formulario queda vacío', async () => {
    cotizar.mockResolvedValue(COT_SOLO);
    await abrir(URL_SOLO);
    expect(cotizar).toHaveBeenCalledWith({
      pasajeros: 2,
      vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
    });
    expect(bloques().length).toBe(2);
    expect(lista().at(0).controls.documento.value).toBe('');
    expect(TestBed.inject(RecorridoReservaService).viajeros()).toBeNull();
  });

  it('si la nueva cotización falla, muestra el error con «Volver al resumen»', async () => {
    cotizar.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { codigo: 'VUELO_NO_DISPONIBLE', mensaje: 'El vuelo 1001 ya no está a la venta.' },
      }),
    );
    await abrir(URL_SOLO);
    expect(texto()).toContain('El vuelo 1001 ya no está a la venta.');
    expect(bloques().length).toBe(0);
    boton('Volver al resumen')!.click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe(VOLVER);
  });

  it('sin viaje válido en la URL manda a la búsqueda', async () => {
    await abrir('/reservar/viajeros?ida=abc');
    expect(TestBed.inject(Router).url).toBe('/vuelos');
    expect(cotizar).not.toHaveBeenCalled();
  });

  it('«Volver al resumen» va a `volver` sin guardar nada', async () => {
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Volver al resumen')!.click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe(VOLVER);
    expect(validarViajeros).not.toHaveBeenCalled();
    expect(TestBed.inject(RecorridoReservaService).viajeros()).toBeNull();
  });

  it('R2.4: con campos vacíos marca cada error, no avanza y deja el foco en el primero', async () => {
    await abrir(URL_SOLO, COT_SOLO);
    boton('Continuar')!.click();
    await asentar();
    expect(validarViajeros).not.toHaveBeenCalled();
    const errores = el().querySelectorAll('mat-error');
    expect(errores.length).toBeGreaterThan(10);
    expect(texto(errores[0])).toContain('Este campo es obligatorio.');
    const foco = document.activeElement as HTMLElement | null;
    expect(foco && el().contains(foco)).toBe(true);
    expect(foco?.closest('app-bloque-viajero')).toBe(bloques()[0]);
  });

  it('R2.5: dos viajeros con el mismo documento marcan el repetido y no avanzan', async () => {
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    lista().at(1).controls.documento.setValue('1088254761');
    boton('Continuar')!.click();
    await asentar();
    expect(validarViajeros).not.toHaveBeenCalled();
    expect(texto(bloques()[1])).toContain(
      'Este documento ya está en otro viajero de esta reserva.',
    );
    expect(texto(bloques()[0])).not.toContain('ya está en otro viajero');
  });

  it('R2.5: correo, teléfono y contacto repetidos se aceptan', async () => {
    validarViajeros.mockResolvedValue(undefined);
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Continuar')!.click();
    await asentar();
    expect(validarViajeros).toHaveBeenCalledTimes(1);
  });

  it('con todo válido valida en el servidor, guarda los viajeros y pasa al paso final', async () => {
    validarViajeros.mockResolvedValue(undefined);
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Continuar')!.click();
    await asentar();
    expect(validarViajeros).toHaveBeenCalledWith(
      [1001],
      expect.arrayContaining([expect.objectContaining({ documento: '1088254761' })]),
    );
    expect(TestBed.inject(RecorridoReservaService).viajeros()?.length).toBe(2);
    const destino = TestBed.inject(Router).url;
    expect(destino.startsWith('/reservar/confirmar?')).toBe(true);
    expect(destino).toContain('ida=1001');
    expect(destino).toContain('claseIda=ECONOMICA');
    expect(destino).toContain('pasajeros=2');
    expect(navegar).toHaveBeenCalled();
  });

  it('mientras valida, «Continuar» queda deshabilitado', async () => {
    let resolver!: () => void;
    validarViajeros.mockReturnValue(new Promise<void>((r) => (resolver = r)));
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Continuar')!.click();
    await asentar();
    const enviar = el().querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(enviar.disabled).toBe(true);
    expect(enviar.getAttribute('aria-busy')).toBe('true');
    resolver();
    await asentar();
  });

  it('R2.6: el error del servidor por documento se ubica en el campo de ese viajero', async () => {
    validarViajeros.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: {
          codigo: 'REGLAS_VIAJEROS',
          mensaje: 'Revisa los viajeros.',
          errores: [
            {
              campo: 'viajeros.1.documento',
              mensaje: 'Este documento ya tiene un tiquete en este vuelo',
            },
          ],
        },
      }),
    );
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Continuar')!.click();
    await asentar();
    expect(texto(bloques()[1])).toContain('Este documento ya tiene un tiquete en este vuelo');
    expect(texto(bloques()[0])).not.toContain('ya tiene un tiquete');
    expect(TestBed.inject(Router).url).toContain('/reservar/viajeros');
    const foco = document.activeElement as HTMLElement | null;
    expect(foco?.closest('app-bloque-viajero')).toBe(bloques()[1]);
  });

  it('R2.7: la falta de un adulto sale en un aviso sobre los botones', async () => {
    validarViajeros.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: {
          codigo: 'REGLAS_VIAJEROS',
          mensaje: 'Revisa los viajeros.',
          errores: [
            { campo: 'viajeros', mensaje: 'Debe viajar al menos una persona mayor de edad.' },
          ],
        },
      }),
    );
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Continuar')!.click();
    await asentar();
    const aviso = el().querySelector('.reservar__reglas');
    expect(aviso?.getAttribute('role')).toBe('alert');
    expect(texto(aviso!)).toContain('Debe viajar al menos una persona mayor de edad.');
    expect(TestBed.inject(Router).url).toContain('/reservar/viajeros');
  });

  it('un 400 con errores por campo los ubica en cada campo', async () => {
    validarViajeros.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: {
          codigo: 'VALIDACION',
          mensaje: 'Datos inválidos.',
          errores: [{ campo: 'viajeros.0.correo', mensaje: 'El correo no es válido.' }],
        },
      }),
    );
    await abrir(URL_SOLO, COT_SOLO);
    llenar();
    boton('Continuar')!.click();
    await asentar();
    expect(texto(bloques()[0])).toContain('El correo no es válido.');
  });

  it('R2.3: «Usar mis datos» llena el viajero 1 con el perfil, sin teléfono ni contacto', async () => {
    obtenerPerfil.mockResolvedValue({
      tipoDocumento: 'CEDULA_CIUDADANIA',
      dni: '1088254763',
      nombres: 'Camila',
      apellidos: 'Restrepo Gil',
      fechaNacimiento: '1990-05-04',
      genero: 'FEMENINO',
      generoOtro: null,
      correo: 'camila@example.test',
    });
    await abrir(URL_SOLO, COT_SOLO);
    boton('Usar mis datos')!.click();
    await asentar();
    const v = lista().at(0).getRawValue();
    expect(v.documento).toBe('1088254763');
    expect(v.nombres).toBe('Camila');
    expect(v.correo).toBe('camila@example.test');
    expect(v.telefono).toBe('');
    expect(v.telefonoContacto).toBe('');
    expect(lista().at(1).controls.documento.value).toBe('');
    expect(el().querySelector<HTMLInputElement>('#viajero-1-documento')?.value).toBe('1088254763');
  });

  it('escribir o pegar más de 15 dígitos deja 15 en los dos teléfonos y el error sigue igual', async () => {
    await abrir(URL_SOLO, COT_SOLO);
    for (const id of ['#viajero-1-telefono', '#viajero-1-telefono-contacto']) {
      const campo = el().querySelector<HTMLInputElement>(id)!;
      campo.value = '+123456789012345678';
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      await asentar();
      expect(campo.value).toBe('+123456789012345');
    }
    expect(lista().at(0).controls.telefono.value).toBe('+123456789012345');
    expect(lista().at(0).controls.telefonoContacto.value).toBe('+123456789012345');
    const campo = el().querySelector<HTMLInputElement>('#viajero-1-telefono')!;
    campo.value = '123';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new Event('blur'));
    await asentar();
    expect(lista().at(0).controls.telefono.errors?.['telefono']?.mensaje).toContain('7 a 15');
  });

  it('si el perfil no carga, muestra el error', async () => {
    obtenerPerfil.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await abrir(URL_SOLO, COT_SOLO);
    boton('Usar mis datos')!.click();
    await asentar();
    expect(texto()).toContain('No hay conexión con el servidor.');
  });

  it('«Editar viajeros» del paso final trae los viajeros escritos', async () => {
    const recorrido = TestBed.inject(RecorridoReservaService);
    await abrir(URL_SOLO, COT_SOLO);
    recorrido.guardarViajeros([viajero(1), viajero(2, { documento: '1088254770' })]);
    await harness.navigateByUrl('/vuelos');
    await harness.navigateByUrl(URL_SOLO, ViajerosReserva);
    await asentar();
    expect(lista().at(0).controls.documento.value).toBe('1088254761');
    expect(lista().at(1).controls.documento.value).toBe('1088254770');
  });

  it('errores de reglas que dejó el paso final aparecen en su campo', async () => {
    const recorrido = TestBed.inject(RecorridoReservaService);
    await abrir(URL_SOLO, COT_SOLO);
    recorrido.guardarViajeros([viajero(1), viajero(2, { documento: '1088254770' })]);
    recorrido.erroresPendientes.set([
      {
        campo: 'viajeros.0.documento',
        mensaje: 'Este documento ya tiene un tiquete en este vuelo',
      },
    ]);
    await harness.navigateByUrl('/vuelos');
    await harness.navigateByUrl(URL_SOLO, ViajerosReserva);
    await asentar();
    expect(texto(bloques()[0])).toContain('Este documento ya tiene un tiquete en este vuelo');
    expect(recorrido.erroresPendientes()).toEqual([]);
  });
});
