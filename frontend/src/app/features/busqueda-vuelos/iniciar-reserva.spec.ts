import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { CarritoApiService } from '../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { Cotizacion } from '../../core/modelos/reserva';
import { UsuarioActual } from '../../core/modelos/usuario';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { RecorridoReservaService } from '../reservar/recorrido-reserva.service';
import { PedidoRecorrido } from '../reservar/parametros-recorrido';
import { IniciarReserva, tituloErrorCarrito } from './iniciar-reserva';

const cliente: UsuarioActual = {
  id: 'u1',
  usuario: 'camila',
  correo: 'camila@example.test',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
  nombres: 'Camila',
  apellidos: 'Restrepo',
  imagenPerfil: null,
};

const pedido: PedidoRecorrido = {
  pasajeros: 2,
  vuelos: [
    { codigo: 1056, clase: 'ECONOMICA' },
    { codigo: 1055, clase: 'PRIMERA' },
  ],
  volver: '/vuelos?viaje=IDA_Y_VUELTA&ida=1056&vuelta=1055',
};

const cotizacion = { vuelos: [], total: '1120000' } as Cotizacion;

describe('IniciarReserva («Reservar» del resumen)', () => {
  const cotizar = vi.fn();
  const consultar = vi.fn();
  const abrirDialogo = vi.fn();
  const agregar = vi.fn();
  let servicio: IniciarReserva;
  let sesion: SesionService;
  let navegar: ReturnType<typeof vi.spyOn>;

  async function crear(usuario: UsuarioActual | null, menor = false): Promise<void> {
    cotizar.mockReset();
    consultar.mockReset();
    abrirDialogo.mockReset();
    agregar.mockReset();
    consultar.mockResolvedValue({ menorDeEdad: menor, tarjetas: [] });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        IniciarReserva,
        { provide: ReservasApiService, useValue: { cotizar } },
        { provide: BilleteraApiService, useValue: { consultar } },
        { provide: CarritoApiService, useValue: { agregar, cantidad: vi.fn() } },
        { provide: MatDialog, useValue: { open: abrirDialogo } },
      ],
    });
    sesion = TestBed.inject(SesionService);
    sesion.usuario.set(usuario);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    servicio = TestBed.inject(IniciarReserva);
    TestBed.tick();
    await Promise.resolve();
    await Promise.resolve();
  }

  it('un visitante no consulta la edad y «Reservar» abre el diálogo de sesión', async () => {
    await crear(null);
    expect(consultar).not.toHaveBeenCalled();
    await servicio.reservar(pedido);
    expect(abrirDialogo).toHaveBeenCalledTimes(1);
    expect(cotizar).not.toHaveBeenCalled();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('un cliente adulto: se entera de que no es menor con GET /billetera', async () => {
    await crear(cliente, false);
    expect(consultar).toHaveBeenCalledTimes(1);
    expect(servicio.menorDeEdad()).toBe(false);
  });

  it('un cliente menor de edad queda marcado', async () => {
    await crear(cliente, true);
    expect(servicio.menorDeEdad()).toBe(true);
  });

  it('si la billetera no responde, no marca al cliente como menor', async () => {
    await crear(cliente);
    consultar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    sesion.usuario.set({ ...cliente, id: 'u2' });
    TestBed.tick();
    await Promise.resolve();
    expect(servicio.menorDeEdad()).toBe(false);
  });

  it('cliente: cotiza con los vuelos y las clases, guarda el recorrido y abre viajeros con la URL', async () => {
    await crear(cliente);
    cotizar.mockResolvedValue(cotizacion);
    await servicio.reservar(pedido);
    expect(cotizar).toHaveBeenCalledWith({ pasajeros: 2, vuelos: pedido.vuelos });
    const recorrido = TestBed.inject(RecorridoReservaService);
    expect(recorrido.pedido()).toEqual(pedido);
    expect(recorrido.cotizacion()).toBe(cotizacion);
    expect(navegar).toHaveBeenCalledWith(['/reservar/viajeros'], {
      queryParams: {
        ida: '1056',
        claseIda: 'ECONOMICA',
        vuelta: '1055',
        claseVuelta: 'PRIMERA',
        pasajeros: '2',
        volver: pedido.volver,
      },
    });
    expect(servicio.error()).toBeNull();
    expect(servicio.procesando()).toBe(false);
  });

  it('mientras cotiza queda «procesando» y un segundo clic no cotiza otra vez', async () => {
    await crear(cliente);
    let resolver!: (c: Cotizacion) => void;
    cotizar.mockReturnValue(new Promise<Cotizacion>((r) => (resolver = r)));
    const primera = servicio.reservar(pedido);
    expect(servicio.procesando()).toBe(true);
    await servicio.reservar(pedido);
    expect(cotizar).toHaveBeenCalledTimes(1);
    resolver(cotizacion);
    await primera;
    expect(servicio.procesando()).toBe(false);
  });

  it.each([
    [
      'LIMITE_TIQUETES',
      'Superas el límite de 5 tiquetes. Ya tienes 3 tiquetes reservados en el vuelo 1056. Solo puedes reservar 2 más.',
    ],
    ['CUPO_INSUFICIENTE', 'El vuelo 1056 ya no tiene 2 cupos en clase Económica.'],
    [
      'VUELO_NO_DISPONIBLE',
      'El vuelo 1056 ya no está a la venta. Elige otro vuelo con «Cambiar vuelo».',
    ],
    ['MENOR_DE_EDAD', 'Debes ser mayor de edad para reservar.'],
  ])('%s: deja el mensaje del servidor y no abre el formulario', async (codigo, mensaje) => {
    await crear(cliente);
    cotizar.mockRejectedValue(new HttpErrorResponse({ status: 409, error: { codigo, mensaje } }));
    await servicio.reservar(pedido);
    expect(servicio.error()).toBe(mensaje);
    expect(navegar).not.toHaveBeenCalled();
    expect(TestBed.inject(RecorridoReservaService).pedido()).toBeNull();
    expect(servicio.procesando()).toBe(false);
  });

  it('limpiarError quita el error; un intento nuevo también lo limpia al empezar', async () => {
    await crear(cliente);
    cotizar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await servicio.reservar(pedido);
    expect(servicio.error()).toBe('No hay conexión con el servidor.');
    servicio.limpiarError();
    expect(servicio.error()).toBeNull();
    await servicio.reservar(pedido);
    cotizar.mockResolvedValue(cotizacion);
    await servicio.reservar(pedido);
    expect(servicio.error()).toBeNull();
  });

  describe('«Agregar al carrito» (C1)', () => {
    const pedidoCarrito = { pasajeros: pedido.pasajeros, vuelos: pedido.vuelos };

    it('C1.4: un visitante ve el diálogo de sesión y no se agrega nada', async () => {
      await crear(null);
      await servicio.agregarAlCarrito(pedidoCarrito);
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(agregar).not.toHaveBeenCalled();
      expect(servicio.agregados()).toBeNull();
    });

    it('C1.2: un cliente agrega los vuelos con su clase, deja el éxito y fija el contador', async () => {
      await crear(cliente);
      agregar.mockResolvedValue({ cantidad: 4 });
      await servicio.agregarAlCarrito(pedidoCarrito);
      expect(agregar).toHaveBeenCalledWith(pedidoCarrito);
      expect(servicio.agregados()).toBe(2);
      expect(servicio.errorCarrito()).toBeNull();
      expect(servicio.agregando()).toBe(false);
      expect(TestBed.inject(ContadorCarritoService).cantidad()).toBe(4);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('el menor sí puede agregar (O4)', async () => {
      await crear(cliente, true);
      agregar.mockResolvedValue({ cantidad: 1 });
      await servicio.agregarAlCarrito({ pasajeros: 1, vuelos: [pedido.vuelos[0]] });
      expect(servicio.menorDeEdad()).toBe(true);
      expect(servicio.agregados()).toBe(1);
    });

    it('mientras agrega queda «agregando» y un segundo clic no envía otra vez', async () => {
      await crear(cliente);
      let resolver!: (c: { cantidad: number }) => void;
      agregar.mockReturnValue(new Promise((r) => (resolver = r)));
      const primera = servicio.agregarAlCarrito(pedidoCarrito);
      expect(servicio.agregando()).toBe(true);
      await servicio.agregarAlCarrito(pedidoCarrito);
      expect(agregar).toHaveBeenCalledTimes(1);
      resolver({ cantidad: 2 });
      await primera;
      expect(servicio.agregando()).toBe(false);
    });

    it.each([
      [
        'VUELO_EN_CARRITO',
        'El vuelo 1056 (Bogotá → Medellín) ya está en tu carrito.',
        'Este viaje ya está en tu carrito.',
      ],
      [
        'CARRITO_LLENO',
        'Tu carrito ya tiene 10 vuelos. El máximo es de 10.',
        'Tu carrito ya tiene 10 vuelos.',
      ],
      [
        'LIMITE_TIQUETES',
        'Ya tienes 3 tiquetes comprados en el vuelo 1056.',
        'Superas el límite de 5 tiquetes.',
      ],
      [
        'VUELO_NO_DISPONIBLE',
        'El vuelo 1055 ya no está a la venta.',
        'El vuelo 1055 ya no está disponible.',
      ],
      [
        'CUPO_INSUFICIENTE',
        'El vuelo 1055 ya no tiene 2 cupos en clase Económica.',
        'El vuelo 1055 ya no está disponible.',
      ],
    ])('C1.3: %s deja su título y el mensaje del servidor', async (codigo, mensaje, titulo) => {
      await crear(cliente);
      agregar.mockRejectedValue(new HttpErrorResponse({ status: 409, error: { codigo, mensaje } }));
      await servicio.agregarAlCarrito(pedidoCarrito);
      expect(servicio.errorCarrito()).toEqual({ titulo, mensaje });
      expect(servicio.agregados()).toBeNull();
    });

    it('un intento nuevo limpia el resultado anterior; limpiarError también', async () => {
      await crear(cliente);
      agregar.mockResolvedValue({ cantidad: 2 });
      await servicio.agregarAlCarrito(pedidoCarrito);
      expect(servicio.agregados()).toBe(2);
      agregar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      await servicio.agregarAlCarrito(pedidoCarrito);
      expect(servicio.agregados()).toBeNull();
      expect(servicio.errorCarrito()?.mensaje).toBe('No hay conexión con el servidor.');
      servicio.limpiarError();
      expect(servicio.errorCarrito()).toBeNull();
    });

    it('tituloErrorCarrito: un código desconocido da un título genérico', () => {
      expect(tituloErrorCarrito('OTRO', 'x')).toBe('No se pudo agregar el viaje al carrito.');
      expect(tituloErrorCarrito('VUELO_NO_DISPONIBLE', 'Ya no está.')).toBe(
        'Uno de los vuelos ya no está disponible.',
      );
    });
  });
});
