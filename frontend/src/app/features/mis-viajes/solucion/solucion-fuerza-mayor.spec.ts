import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { PaginaSolucion } from '../../../core/modelos/fuerza-mayor';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { ResultadoDialogoSolucion } from './dialogo-confirmar-solucion';
import { SolucionFuerzaMayor } from './solucion-fuerza-mayor';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

const salida = (fecha: string, hora: string) => ({
  instante: '2026-11-27T14:00:00.000Z',
  fecha,
  hora,
  ciudad: 'Bogotá',
  zona: 'UTC-5',
});

const candidato = (
  codigo: number,
  accion: 'REPROGRAMAR' | 'REUBICAR',
  eco: number,
  pri: number,
  destino = 'Medellín',
) => ({
  codigo,
  origen: 'Bogotá',
  destino,
  tipo: 'NACIONAL' as const,
  salida: salida('28/11/2026', '09:00'),
  accion,
  cupos: { ECONOMICA: eco, PRIMERA: pri },
});

const viajero = (
  id: string,
  nombres: string,
  extra: Partial<PaginaSolucion['viajeros'][0]> = {},
) => ({
  idTiquete: id,
  nombres,
  apellidos: 'Restrepo',
  menor: false,
  edad: 34,
  clase: 'ECONOMICA' as const,
  precioPagado: '180000',
  vuelosNoDisponibles: [] as number[],
  ...extra,
});

function pagina(parcial: Partial<PaginaSolucion> = {}): PaginaSolucion {
  return {
    idReserva: ID,
    codigoReserva: 'R000500',
    vuelo: {
      codigo: 1020,
      origen: 'Bogotá',
      destino: 'Medellín',
      tipo: 'NACIONAL',
      salida: salida('27/11/2026', '09:00'),
    },
    motivo: 'Condiciones meteorológicas adversas',
    plazo: '2026-11-27T13:00:00.000Z',
    tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
    incluyeMenor: false,
    viajeros: [viajero('t1', 'Camila'), viajero('t2', 'Mateo')],
    candidatos: [
      candidato(1021, 'REPROGRAMAR', 12, 3),
      candidato(1022, 'REPROGRAMAR', 0, 3),
      candidato(1030, 'REUBICAR', 5, 5, 'Cali'),
    ],
    ocupacion: [],
    ...parcial,
  };
}

const rechazo = (estado: number, codigo: string, mensaje: string, errores = [] as unknown[]) =>
  new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, errores },
  });

describe('SolucionFuerzaMayor (HU-12, página del comprador)', () => {
  const obtenerSolucion = vi.fn();
  const abrirDialogo = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const boton = () => el().querySelector<HTMLButtonElement>('.resumen__boton')!;
  const bloques = () => Array.from(el().querySelectorAll('.bloque'));
  /** Filas «Reprogramados → 2» del resumen. */
  const filas = () =>
    Object.fromEntries(
      Array.from(el().querySelectorAll('.resumen__filas > div')).map((f) => [
        texto(f.querySelector('dt')!),
        texto(f.querySelector('dd')!),
      ]),
    );
  const radio = (b: Element, parte: string) =>
    Array.from(b.querySelectorAll<HTMLElement>('mat-radio-button')).find((r) =>
      r.textContent?.includes(parte),
    )!;

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function elegir(b: Element, parte: string): Promise<void> {
    radio(b, parte).querySelector<HTMLInputElement>('input')!.click();
    await asentar();
  }

  async function abrir(respuesta: PaginaSolucion | HttpErrorResponse): Promise<void> {
    obtenerSolucion.mockReset();
    if (respuesta instanceof HttpErrorResponse) {
      obtenerSolucion.mockRejectedValue(respuesta);
    } else {
      obtenerSolucion.mockResolvedValue(respuesta);
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/mis-viajes/${ID}/solucion`, SolucionFuerzaMayor);
    await asentar();
  }

  beforeEach(() => {
    abrirDialogo.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'mis-viajes/:id/solucion', component: SolucionFuerzaMayor },
          { path: 'mis-viajes/:id', component: SolucionFuerzaMayor },
          { path: 'mis-viajes', component: SolucionFuerzaMayor },
        ]),
        { provide: ReservasApiService, useValue: { obtenerSolucion } },
      ],
    });
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation((() => ({
      afterClosed: () => of(abrirDialogo()),
    })) as never);
  });

  it('F3.1: muestra el título, el vuelo cancelado, el motivo, el plazo y un bloque por viajero', async () => {
    await abrir(pagina());
    expect(obtenerSolucion).toHaveBeenCalledWith(ID);
    expect(texto(el().querySelector('h1')!)).toBe('Elige la solución de tu compra R000500');
    const vuelo = texto(el().querySelector('.vuelo')!);
    expect(vuelo).toContain('Vuelo 1020 · Bogotá → Medellín');
    expect(vuelo).toContain('CANCELADO');
    expect(vuelo).toContain('Motivo de la cancelación: Condiciones meteorológicas adversas');
    expect(texto(el())).toContain(
      'Tienes hasta el 27/11/2026 a las 08:00 (hora de Colombia). Si no eliges, reembolsaremos todo a Débito •••• 4417.',
    );
    expect(bloques()).toHaveLength(2);
    const primero = texto(bloques()[0]);
    expect(primero).toContain('Camila Restrepo');
    expect(primero).toContain('Económica · $180.000');
    expect(primero).toContain('Reprogramar');
    expect(primero).toContain('Reubicar');
    expect(primero).toContain('Reembolsar $180.000 a Débito •••• 4417');
  });

  it('F3.4: «Confirmar la solución» está inactivo y dice cuántos faltan', async () => {
    await abrir(pagina());
    expect(texto(boton())).toContain('Confirmar la solución');
    expect(boton().getAttribute('aria-disabled')).toBe('true');
    expect(texto(el().querySelector('#ayuda-confirmar')!)).toBe('Faltan 2 viajeros');
    expect(texto(el().querySelector('.resumen')!)).toContain('Elegidos 0 de 2');

    await elegir(bloques()[0], 'Reembolsar');
    expect(texto(el().querySelector('#ayuda-confirmar')!)).toBe('Falta 1 viajero');
    expect(boton().getAttribute('aria-disabled')).toBe('true');

    await elegir(bloques()[1], 'Reembolsar');
    expect(el().querySelector('#ayuda-confirmar')).toBeNull();
    expect(boton().getAttribute('aria-disabled')).not.toBe('true');
    const resumen = texto(el().querySelector('.resumen')!);
    expect(resumen).toContain('Elegidos 2 de 2');
    expect(filas()).toEqual({ Reprogramados: '0', Reubicados: '0', Reembolsados: '2' });
    expect(resumen).toContain('$360.000');
  });

  it('F3.2: Reprogramar lista solo vuelos de la misma ruta; el sin cupo va deshabilitado con su razón', async () => {
    await abrir(pagina());
    expect(bloques()[0].querySelector('.vuelos')).toBeNull();
    await elegir(bloques()[0], 'Reprogramar');
    const lista = Array.from(bloques()[0].querySelectorAll('.vuelos mat-radio-button'));
    expect(lista.map((r) => texto(r))).toEqual([
      expect.stringContaining('Vuelo 1021 · Bogotá → Medellín'),
      expect.stringContaining('Vuelo 1022 · Bogotá → Medellín'),
    ]);
    expect(texto(lista[0])).toContain('12 libres en económica');
    expect(lista[0].querySelector<HTMLInputElement>('input')!.disabled).toBe(false);
    expect(texto(lista[1])).toContain('Sin cupos en económica');
    expect(lista[1].querySelector<HTMLInputElement>('input')!.disabled).toBe(true);
    // El viajero sigue pendiente hasta que elige el vuelo.
    expect(texto(el().querySelector('#ayuda-confirmar')!)).toBe('Faltan 2 viajeros');
  });

  it('Reubicar ofrece solo los vuelos con origen o destino en común', async () => {
    await abrir(pagina());
    await elegir(bloques()[0], 'Reubicar');
    const lista = Array.from(bloques()[0].querySelectorAll('.vuelos mat-radio-button'));
    expect(lista).toHaveLength(1);
    expect(texto(lista[0])).toContain('Vuelo 1030 · Bogotá → Cali');
  });

  it('RF-20 y J4: el vuelo que ese viajero no puede usar no se ofrece', async () => {
    await abrir(
      pagina({
        viajeros: [
          viajero('t1', 'Camila', { vuelosNoDisponibles: [1021] }),
          viajero('t2', 'Mateo'),
        ],
      }),
    );
    await elegir(bloques()[0], 'Reprogramar');
    const lista = Array.from(bloques()[0].querySelectorAll('.vuelos mat-radio-button'));
    expect(lista.map((r) => texto(r))).toEqual([expect.stringContaining('Vuelo 1022')]);
  });

  it('sin vuelos de un tipo, dice que no hay', async () => {
    await abrir(pagina({ candidatos: [candidato(1030, 'REUBICAR', 5, 5, 'Cali')] }));
    await elegir(bloques()[0], 'Reprogramar');
    expect(texto(bloques()[0])).toContain('No hay vuelos para reprogramar.');
    await elegir(bloques()[1], 'Reubicar');
    expect(texto(bloques()[1])).not.toContain('No hay vuelos para reubicar.');
  });

  it('F3.5: con un menor hay una sola solución y un solo vuelo para toda la reserva', async () => {
    await abrir(
      pagina({
        incluyeMenor: true,
        viajeros: [viajero('t1', 'Camila'), viajero('t2', 'Mateo', { menor: true, edad: 9 })],
      }),
    );
    expect(bloques()).toHaveLength(1);
    const bloque = texto(bloques()[0]);
    expect(bloque).toContain('Solución de la reserva');
    expect(bloque).toContain('Incluye un menor');
    expect(bloque).toContain('Reembolsar $360.000 a Débito •••• 4417');
    expect(texto(el())).toContain('misma solución y el mismo vuelo');

    await elegir(bloques()[0], 'Reprogramar');
    await elegir(bloques()[0].querySelector('.vuelos')!, 'Vuelo 1021');
    expect(texto(el().querySelector('.resumen')!)).toContain('Elegidos 2 de 2');
    expect(filas()['Reprogramados']).toBe('2');
    expect(boton().getAttribute('aria-disabled')).not.toBe('true');
  });

  it('el cupo acumulado de la reserva se marca y bloquea el botón', async () => {
    await abrir(
      pagina({
        candidatos: [candidato(1021, 'REPROGRAMAR', 1, 3)],
        viajeros: [viajero('t1', 'Camila'), viajero('t2', 'Mateo')],
      }),
    );
    await elegir(bloques()[0], 'Reprogramar');
    await elegir(bloques()[0].querySelector('.vuelos')!, 'Vuelo 1021');
    await elegir(bloques()[1], 'Reprogramar');
    await elegir(bloques()[1].querySelector('.vuelos')!, 'Vuelo 1021');
    const mensaje = 'El vuelo 1021 tiene 1 cupo libre en económica y elegiste 2.';
    expect(texto(bloques()[0])).toContain(mensaje);
    expect(texto(bloques()[1])).toContain(mensaje);
    expect(texto(el().querySelector('.resumen')!)).toContain(mensaje);
    expect(boton().getAttribute('aria-disabled')).toBe('true');
    expect(texto(el().querySelector('#ayuda-confirmar')!)).toBe(
      'Corrige los puntos marcados para continuar.',
    );
  });

  it('abre el diálogo final con lo elegido y, al confirmar, va al detalle con el aviso', async () => {
    await abrir(pagina());
    await elegir(bloques()[0], 'Reprogramar');
    await elegir(bloques()[0].querySelector('.vuelos')!, 'Vuelo 1021');
    await elegir(bloques()[1], 'Reembolsar');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    abrirDialogo.mockReturnValue({
      tipo: 'confirmada',
      resultado: {
        idReserva: ID,
        codigoReserva: 'R000500',
        reprogramados: 1,
        reubicados: 0,
        reembolsados: 1,
        totalReembolsado: '180000',
        reservasNuevas: [{ id: 'n1', codigoReserva: 'R000510', codigoVuelo: 1021 }],
      },
    } satisfies ResultadoDialogoSolucion);
    boton().click();
    await asentar();
    const abrirMock = vi.mocked(TestBed.inject(MatDialog).open);
    const datos = (abrirMock.mock.calls[0][1] as { data: Record<string, unknown> }).data;
    expect(datos['idReserva']).toBe(ID);
    expect(datos['soluciones']).toEqual([
      { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1021 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' },
    ]);
    expect(datos['tarjeta']).toBe('Débito •••• 4417');
    expect(navegar).toHaveBeenCalledWith(`/mis-viajes/${ID}`, {
      state: {
        avisoDetalle: {
          tipo: 'exito',
          texto: 'Guardamos la solución de R000500 y te enviamos la confirmación por correo.',
        },
      },
    });
  });

  it('F3.6: un rechazo por cupo marca al viajero, recarga los candidatos y conserva lo demás', async () => {
    await abrir(pagina());
    await elegir(bloques()[0], 'Reprogramar');
    await elegir(bloques()[0].querySelector('.vuelos')!, 'Vuelo 1021');
    await elegir(bloques()[1], 'Reembolsar');
    obtenerSolucion.mockResolvedValue(
      pagina({
        candidatos: [candidato(1021, 'REPROGRAMAR', 0, 3), candidato(1022, 'REPROGRAMAR', 2, 3)],
      }),
    );
    abrirDialogo.mockReturnValue({
      tipo: 'rechazada',
      rechazo: {
        estado: 409,
        codigo: 'CUPO_INSUFICIENTE',
        mensaje: 'El vuelo 1021 tiene 0 cupos libres en económica y elegiste 1.',
        errores: [
          {
            campo: 'vuelo:1021:ECONOMICA',
            mensaje: 'El vuelo 1021 tiene 0 cupos libres en económica y elegiste 1.',
          },
        ],
      },
    } satisfies ResultadoDialogoSolucion);
    boton().click();
    await asentar();
    expect(obtenerSolucion).toHaveBeenCalledTimes(2);
    // El reembolso de Mateo se conserva; Camila sigue con «Reprogramar» y debe elegir otro vuelo.
    expect(texto(el().querySelector('.resumen')!)).toContain('Elegidos 1 de 2');
    expect(texto(bloques()[0])).toContain('Sin cupos en económica');
    expect(texto(bloques()[0])).toContain('Elige el vuelo nuevo');
    expect(texto(el().querySelector('#ayuda-confirmar')!)).toBe('Falta 1 viajero');
  });

  it('F3.7: un 400 en un viajero se marca en su bloque', async () => {
    await abrir(pagina());
    await elegir(bloques()[0], 'Reprogramar');
    await elegir(bloques()[0].querySelector('.vuelos')!, 'Vuelo 1021');
    await elegir(bloques()[1], 'Reembolsar');
    abrirDialogo.mockReturnValue({
      tipo: 'rechazada',
      rechazo: {
        estado: 400,
        codigo: 'VALIDACION',
        mensaje: 'Revisa los datos.',
        errores: [
          { campo: 'soluciones[0]', mensaje: 'Este documento ya tiene un tiquete en este vuelo.' },
        ],
      },
    } satisfies ResultadoDialogoSolucion);
    boton().click();
    await asentar();
    expect(texto(bloques()[0])).toContain('Este documento ya tiene un tiquete en este vuelo.');
    expect(texto(bloques()[1])).not.toContain('Este documento');
    // Al cambiar de vuelo el error desaparece.
    await elegir(bloques()[0], 'Reembolsar');
    expect(texto(bloques()[0])).not.toContain('Este documento');
  });

  it('F3.7: PLAZO_VENCIDO al confirmar lleva al detalle con el mensaje del 409', async () => {
    await abrir(pagina());
    await elegir(bloques()[0], 'Reembolsar');
    await elegir(bloques()[1], 'Reembolsar');
    const mensaje =
      'Se venció el plazo para elegir. Reembolsaremos todo a Débito •••• 4417 en los próximos minutos.';
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    abrirDialogo.mockReturnValue({
      tipo: 'rechazada',
      rechazo: { estado: 409, codigo: 'PLAZO_VENCIDO', mensaje, errores: [] },
    } satisfies ResultadoDialogoSolucion);
    boton().click();
    await asentar();
    expect(navegar).toHaveBeenCalledWith(`/mis-viajes/${ID}`, {
      state: { avisoDetalle: { tipo: 'aviso', texto: mensaje } },
    });
  });

  it('F3.7: ya resuelta al abrir no ofrece elegir y enlaza al detalle', async () => {
    await abrir(rechazo(409, 'SOLUCION_NO_DISPONIBLE', 'Esta compra ya tiene solución.'));
    expect(texto(el())).toContain('Esta compra ya tiene solución.');
    expect(el().querySelector('.bloque')).toBeNull();
    expect(el().querySelector('.resumen__boton')).toBeNull();
    expect(el().querySelector('a[href$="/mis-viajes/' + ID + '"]')).not.toBeNull();
  });

  it('F3.7: con el plazo vencido al abrir no ofrece elegir y muestra el mensaje del 409', async () => {
    await abrir(
      rechazo(
        409,
        'PLAZO_VENCIDO',
        'Se venció el plazo para elegir. Reembolsaremos todo a Débito •••• 4417 en los próximos minutos.',
      ),
    );
    expect(texto(el())).toContain('Se venció el plazo para elegir.');
    expect(el().querySelector('.bloque')).toBeNull();
  });

  it('una compra ajena o inexistente muestra «no encontrada»', async () => {
    await abrir(rechazo(404, 'NO_ENCONTRADO', 'No encontramos esa reserva.'));
    expect(texto(el())).toContain('No encontramos esa reserva.');
    expect(el().querySelector('.bloque')).toBeNull();
  });

  it('un error de red muestra el aviso y «Reintentar» vuelve a pedir los datos', async () => {
    await abrir(new HttpErrorResponse({ status: 0 }));
    expect(texto(el())).toContain('No hay conexión con el servidor.');
    obtenerSolucion.mockResolvedValue(pagina());
    Array.from(el().querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Reintentar'))!
      .click();
    await asentar();
    expect(bloques()).toHaveLength(2);
  });
});
