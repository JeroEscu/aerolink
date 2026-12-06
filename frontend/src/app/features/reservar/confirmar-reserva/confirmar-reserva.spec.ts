import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { Cotizacion, ViajeroEntrada, VueloCotizado } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { PagoEnCursoService } from '../../pago/pago-en-curso.service';
import { RecorridoReservaService } from '../recorrido-reserva.service';
import { ConfirmarReserva } from './confirmar-reserva';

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
    // 14:41 UTC = 09:41 en Colombia
    vencimientoEstimado: '2026-11-20T14:41:00.000Z',
    ...parcial,
  };
}

const COT_SOLO: Cotizacion = { vuelos: [vuelo(1001, 'Pereira', 'Bogotá')], total: '420000' };
const COT_IDA_VUELTA: Cotizacion = {
  vuelos: [
    vuelo(1056, 'Bogotá', 'Medellín'),
    vuelo(1055, 'Medellín', 'Bogotá', {
      clase: 'PRIMERA',
      precioTiquete: '350000',
      subtotal: '700000',
      vencimientoEstimado: '2026-11-21T01:00:00.000Z',
    }),
  ],
  total: '1120000',
};

const viajeros: ViajeroEntrada[] = [
  {
    tipoDocumento: 'CEDULA_CIUDADANIA',
    documento: '1088254763',
    nombres: 'Camila',
    apellidos: 'Restrepo Gil',
    fechaNacimiento: '1990-05-04',
    genero: 'FEMENINO',
    telefono: '3001234567',
    correo: 'camila@example.test',
    nombreContacto: 'Julián Restrepo',
    telefonoContacto: '3109876543',
  },
  {
    tipoDocumento: 'PASAPORTE',
    documento: 'PE084512',
    nombres: 'Julián David',
    apellidos: 'Restrepo Gil',
    fechaNacimiento: '2012-02-01',
    genero: 'MASCULINO',
    telefono: '3001234567',
    correo: 'camila@example.test',
    nombreContacto: 'Julián Restrepo',
    telefonoContacto: '3109876543',
  },
];

const URL_SOLO = `/reservar/confirmar?ida=1001&claseIda=ECONOMICA&pasajeros=2&volver=${encodeURIComponent('/vuelos?viaje=SOLO_IDA&ida=1001')}`;
const URL_IDA_VUELTA =
  '/reservar/confirmar?ida=1056&claseIda=ECONOMICA&vuelta=1055&claseVuelta=PRIMERA&pasajeros=2' +
  `&volver=${encodeURIComponent('/vuelos?viaje=IDA_Y_VUELTA')}`;

const error = (estado: number, codigo: string, mensaje: string, errores?: unknown) =>
  new HttpErrorResponse({ status: estado, error: { codigo, mensaje, errores } });

@Component({ template: '' })
class Vacia {}

describe('ConfirmarReserva (HU-15, R3)', () => {
  const confirmar = vi.fn();
  const cotizar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const botonConfirmar = () => el().querySelector<HTMLButtonElement>('.opcion__accion');
  const botonPagar = () => el().querySelector<HTMLButtonElement>('.pago__accion');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(
    url: string,
    cotizacion: Cotizacion | null = COT_SOLO,
    conViajeros: ViajeroEntrada[] | null = viajeros,
  ): Promise<void> {
    const recorrido = TestBed.inject(RecorridoReservaService);
    if (cotizacion !== null) {
      const params = new URL(url, 'http://x').searchParams;
      recorrido.iniciar(
        {
          pasajeros: Number(params.get('pasajeros')),
          vuelos: cotizacion.vuelos.map((v) => ({ codigo: v.codigo, clase: v.clase })),
          volver: params.get('volver')!,
        },
        cotizacion,
      );
      if (conViajeros !== null) {
        recorrido.guardarViajeros(conViajeros);
      }
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await asentar();
  }

  beforeEach(() => {
    confirmar.mockReset();
    cotizar.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'vuelos', component: Vacia },
          { path: 'reservar/viajeros', component: Vacia },
          { path: 'reservar/confirmar', component: ConfirmarReserva },
          { path: 'reservar/confirmada', component: Vacia },
        ]),
        { provide: ReservasApiService, useValue: { confirmar, cotizar } },
      ],
    });
  });

  it('R3.1: muestra el vuelo con su clase, precio, subtotal y plazo, los viajeros y el total', async () => {
    await abrir(URL_SOLO);
    expect(texto(el().querySelector('h1')!)).toBe('Revisa y confirma tu viaje');
    const vuelo = texto(el().querySelector('.vuelo')!);
    expect(vuelo).toContain('Vuelo de ida');
    expect(vuelo).toContain('Vuelo 1001');
    expect(vuelo).toContain('Económica');
    expect(vuelo).toContain('Pereira → Bogotá');
    expect(vuelo).toContain('08:10 · Pereira, UTC-5');
    expect(vuelo).toContain('55 min');
    expect(vuelo).toContain('2 pasajeros × $210.000');
    expect(vuelo).toContain('$420.000');
    expect(vuelo).toContain('Si reservas, pagas antes del 20/11/2026 a las 09:41');
    const filas = Array.from(el().querySelectorAll('.viajero'));
    expect(filas.length).toBe(2);
    expect(texto(filas[0])).toContain('Camila Restrepo Gil');
    expect(texto(filas[0])).toContain('Cédula de ciudadanía · 1088254763');
    expect(texto(filas[1])).toContain('Pasaporte · PE084512');
    expect(texto(el().querySelector('.total')!)).toContain('Total de la reserva$420.000');
    expect(el().querySelector('.total__ayuda')).toBeNull();
    expect(getComputedStyle(el().querySelector('.total__fila')!).alignItems).toBe('center');
    expect(texto(el().querySelector('.confirmar__contenido')!)).toContain('Editar viajeros');
  });

  it('C1.5: las dos opciones, «Confirmar la reserva» y «Completar el pago» (HU15-V11)', async () => {
    await abrir(URL_SOLO);
    expect(texto(botonConfirmar()!)).toContain('Confirmar la reserva');
    expect(el().querySelectorAll('.opcion button').length).toBe(2);
    const opciones = Array.from(el().querySelectorAll('.opcion'));
    expect(texto(opciones[0])).toContain('Reservar ahora, pagar después');
    expect(texto(opciones[1])).toContain('Pagar ahora');
    expect(texto(botonPagar()!)).toContain('Completar el pago');
    expect(botonPagar()!.classList).toContain('mat-mdc-unelevated-button');
    expect(botonConfirmar()!.classList).toContain('mat-mdc-outlined-button');
  });

  it('C1.5: «Completar el pago» guarda el pago directo y navega a /pago sin crear nada', async () => {
    await abrir(URL_IDA_VUELTA, COT_IDA_VUELTA);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    botonPagar()!.click();
    const datos = TestBed.inject(PagoEnCursoService).datos();
    expect(datos?.origen).toBe('DIRECTO');
    expect(datos?.origen === 'DIRECTO' && datos.viajeros).toEqual(viajeros);
    expect(datos?.origen === 'DIRECTO' && datos.cotizacion).toEqual(COT_IDA_VUELTA);
    const [ruta, extras] = navegar.mock.calls[0] as [
      string[],
      { queryParams: Record<string, string> },
    ];
    expect(ruta).toEqual(['/pago']);
    expect(extras.queryParams).toMatchObject({
      ida: '1056',
      claseIda: 'ECONOMICA',
      vuelta: '1055',
      claseVuelta: 'PRIMERA',
      pasajeros: '2',
    });
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('con ida y vuelta muestra los dos vuelos, cada uno con su plazo, y el total general', async () => {
    await abrir(URL_IDA_VUELTA, COT_IDA_VUELTA);
    const vuelos = Array.from(el().querySelectorAll('.vuelo'));
    expect(vuelos.length).toBe(2);
    expect(texto(vuelos[0])).toContain('Vuelo de ida');
    expect(texto(vuelos[1])).toContain('Vuelo de regreso');
    expect(texto(vuelos[1])).toContain('Primera clase');
    expect(texto(vuelos[1])).toContain('Si reservas, pagas antes del 20/11/2026 a las 20:00');
    expect(texto(el().querySelector('.total')!)).toContain('$1.120.000');
    expect(el().querySelectorAll('.viajero').length).toBe(2);
  });

  it('con descuento dice el porcentaje', async () => {
    await abrir(URL_SOLO, {
      vuelos: [
        vuelo(1001, 'Pereira', 'Bogotá', { porcentajeDescuento: 10, precioTiquete: '189000' }),
      ],
      total: '378000',
    });
    expect(texto(el().querySelector('.vuelo')!)).toContain('con 10 % de descuento');
  });

  it('sin viajeros en memoria (recarga) vuelve al formulario con los mismos parámetros', async () => {
    await abrir(URL_SOLO, null);
    const url = TestBed.inject(Router).url;
    expect(url.startsWith('/reservar/viajeros?')).toBe(true);
    expect(url).toContain('ida=1001');
    expect(url).toContain('claseIda=ECONOMICA');
    expect(url).toContain('pasajeros=2');
  });

  it('con la cotización pero sin viajeros también vuelve al formulario', async () => {
    await abrir(URL_SOLO, COT_SOLO, null);
    expect(TestBed.inject(Router).url.startsWith('/reservar/viajeros?')).toBe(true);
  });

  it('sin viaje en la URL manda a la búsqueda', async () => {
    await abrir('/reservar/confirmar', null);
    expect(TestBed.inject(Router).url).toBe('/vuelos');
  });

  it('«Editar viajeros» vuelve al formulario sin perder los viajeros', async () => {
    await abrir(URL_SOLO);
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Editar viajeros'))!
      .click();
    await asentar();
    expect(TestBed.inject(Router).url.startsWith('/reservar/viajeros?')).toBe(true);
    expect(TestBed.inject(RecorridoReservaService).viajeros()).toEqual(viajeros);
  });

  it('R3.2: confirma con los precios cotizados, limpia el servicio y navega a la confirmada sin dejar historial', async () => {
    confirmar.mockResolvedValue({ reservas: [{ id: 'id-a' }] });
    await abrir(URL_SOLO);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
    botonConfirmar()!.click();
    await asentar();
    expect(confirmar).toHaveBeenCalledWith({
      vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '210000' }],
      viajeros,
    });
    expect(TestBed.inject(RecorridoReservaService).viajeros()).toBeNull();
    expect(TestBed.inject(RecorridoReservaService).pedido()).toBeNull();
    expect(navegar).toHaveBeenCalledWith(
      ['/reservar/confirmada'],
      expect.objectContaining({ queryParams: { ids: 'id-a' }, replaceUrl: true }),
    );
    expect(TestBed.inject(Router).url).toBe('/reservar/confirmada?ids=id-a');
  });

  it('R3.3: con ida y vuelta envía los dos vuelos y navega con los dos ids', async () => {
    confirmar.mockResolvedValue({ reservas: [{ id: 'id-a' }, { id: 'id-b' }] });
    await abrir(URL_IDA_VUELTA, COT_IDA_VUELTA);
    botonConfirmar()!.click();
    await asentar();
    expect(confirmar.mock.calls[0][0].vuelos).toEqual([
      { codigo: 1056, clase: 'ECONOMICA', precioTiquete: '210000' },
      { codigo: 1055, clase: 'PRIMERA', precioTiquete: '350000' },
    ]);
    expect(TestBed.inject(Router).url).toBe('/reservar/confirmada?ids=id-a,id-b');
  });

  it('mientras confirma, el botón queda deshabilitado y no se envía dos veces', async () => {
    let resolver!: (v: unknown) => void;
    confirmar.mockReturnValue(new Promise((r) => (resolver = r)));
    await abrir(URL_SOLO);
    botonConfirmar()!.click();
    await asentar();
    expect(botonConfirmar()!.disabled).toBe(true);
    expect(botonConfirmar()!.getAttribute('aria-busy')).toBe('true');
    expect(texto(botonConfirmar()!)).toContain('Confirmando…');
    botonConfirmar()!.click();
    expect(confirmar).toHaveBeenCalledTimes(1);
    resolver({ reservas: [{ id: 'id-a' }] });
    await asentar();
  });

  describe('el precio cambió', () => {
    const nueva: Cotizacion = {
      vuelos: [
        vuelo(1001, 'Pereira', 'Bogotá', {
          precioTiquete: '189000',
          subtotal: '378000',
          porcentajeDescuento: 10,
        }),
      ],
      total: '378000',
    };

    async function precioCambiado(): Promise<void> {
      confirmar.mockRejectedValueOnce(
        error(
          409,
          'PRECIO_CAMBIADO',
          'El precio del vuelo 1001 cambió. Revisa el total nuevo antes de confirmar.',
        ),
      );
      cotizar.mockResolvedValue(nueva);
      await abrir(URL_SOLO);
      botonConfirmar()!.click();
      await asentar();
    }

    it('no crea nada, recotiza y muestra el total anterior y el nuevo', async () => {
      await precioCambiado();
      expect(cotizar).toHaveBeenCalledWith({
        pasajeros: 2,
        vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
      });
      const aviso = texto(el().querySelector('.confirmar__aviso')!);
      expect(aviso).toContain('El precio cambió.');
      expect(aviso).toContain('Vuelo 1001: antes $210.000, ahora $189.000 por tiquete.');
      expect(aviso).toContain('Total anterior $420.000 · Total nuevo $378.000');
      expect(aviso).toContain('No se creó ninguna reserva ni se guardó ningún cupo.');
      expect(texto(el().querySelector('.total')!)).toContain('$378.000');
    });

    it('el botón pasa a «Confirmar por $nuevo» y envía los precios nuevos', async () => {
      await precioCambiado();
      expect(texto(botonConfirmar()!)).toContain('Confirmar por $378.000');
      confirmar.mockResolvedValue({ reservas: [{ id: 'id-a' }] });
      botonConfirmar()!.click();
      await asentar();
      expect(confirmar).toHaveBeenLastCalledWith({
        vuelos: [{ codigo: 1001, clase: 'ECONOMICA', precioTiquete: '189000' }],
        viajeros,
      });
      expect(TestBed.inject(Router).url).toBe('/reservar/confirmada?ids=id-a');
    });

    it('si al recotizar da otro error, lo muestra como cualquier otro', async () => {
      confirmar.mockRejectedValueOnce(error(409, 'PRECIO_CAMBIADO', 'Cambió.'));
      cotizar.mockRejectedValue(
        error(409, 'CUPO_INSUFICIENTE', 'El vuelo 1001 ya no tiene 2 cupos en clase Económica.'),
      );
      await abrir(URL_SOLO);
      botonConfirmar()!.click();
      await asentar();
      expect(texto()).toContain('El vuelo 1001 ya no tiene 2 cupos en clase Económica.');
      expect(texto()).toContain('No se creó ninguna reserva ni se guardó ningún cupo.');
    });
  });

  describe('R3.5: otros errores (HU15-V14)', () => {
    it.each([
      ['CUPO_INSUFICIENTE', 'El vuelo 1001 ya no tiene 2 cupos en clase Económica.'],
      [
        'VUELO_NO_DISPONIBLE',
        'El vuelo 1001 ya no está a la venta. Elige otro vuelo con «Cambiar vuelo».',
      ],
      [
        'LIMITE_TIQUETES',
        'Superas el límite de 5 tiquetes. Ya tienes 3 tiquetes reservados en el vuelo 1001. Solo puedes reservar 2 más.',
      ],
    ])('%s: muestra el texto del servidor y que no se creó nada', async (codigo, mensaje) => {
      confirmar.mockRejectedValue(error(409, codigo, mensaje));
      await abrir(URL_SOLO);
      botonConfirmar()!.click();
      await asentar();
      const aviso = el().querySelector('.confirmar__aviso')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(texto(aviso)).toContain(mensaje);
      expect(texto(aviso)).toContain('No se creó ninguna reserva ni se guardó ningún cupo.');
      expect(TestBed.inject(Router).url.startsWith('/reservar/confirmar')).toBe(true);
      expect(botonConfirmar()!.disabled).toBe(false);
      expect(TestBed.inject(RecorridoReservaService).viajeros()).toEqual(viajeros);
    });

    it('sin conexión muestra el mensaje y deja reintentar', async () => {
      confirmar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      await abrir(URL_SOLO);
      botonConfirmar()!.click();
      await asentar();
      expect(texto(el().querySelector('.confirmar__aviso')!)).toContain(
        'No hay conexión con el servidor.',
      );
      expect(botonConfirmar()!.disabled).toBe(false);
    });
  });

  it('REGLAS_VIAJEROS vuelve al formulario con los errores para ubicarlos', async () => {
    const errores = [
      {
        campo: 'viajeros.1.documento',
        mensaje: 'Este documento ya tiene un tiquete en este vuelo',
      },
    ];
    confirmar.mockRejectedValue(error(409, 'REGLAS_VIAJEROS', 'Revisa los viajeros.', errores));
    await abrir(URL_SOLO);
    botonConfirmar()!.click();
    await asentar();
    expect(TestBed.inject(Router).url.startsWith('/reservar/viajeros?')).toBe(true);
    expect(TestBed.inject(RecorridoReservaService).erroresPendientes()).toEqual(errores);
    expect(TestBed.inject(RecorridoReservaService).viajeros()).toEqual(viajeros);
  });
});
