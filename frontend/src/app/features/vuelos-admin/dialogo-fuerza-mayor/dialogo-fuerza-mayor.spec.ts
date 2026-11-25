import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { ResultadoFuerzaMayor } from '../../../core/modelos/fuerza-mayor';
import { FilaVuelo, VentasVuelo } from '../../../core/modelos/vuelo';
import { FuerzaMayorApiService } from '../../../core/vuelos/fuerza-mayor-api.service';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { DialogoFuerzaMayor, ResultadoDialogoFuerzaMayor } from './dialogo-fuerza-mayor';

const fila: FilaVuelo = {
  codigo: 1005,
  origen: 'Bogotá',
  destino: 'Medellín',
  tipo: 'NACIONAL',
  salida: { instante: 'x', fecha: '31/10/2026', hora: '14:20', ciudad: 'Bogotá', zona: 'UTC-5' },
  estado: 'PROGRAMADO',
  costoEconomica: 185000,
  costoPrimera: 410000,
  puerta: 'C1',
  cupos: { PRIMERA: 14, ECONOMICA: 61 },
  promocion: null,
  tieneVentas: true,
  version: 2,
};

const ventasConVentana: VentasVuelo = {
  tiquetesPagados: 175,
  reservasSinPagar: 6,
  reservasPagadas: 40,
  sinVentana: false,
};

const resultado: ResultadoFuerzaMayor = {
  codigo: 1005,
  estado: 'CANCELADO',
  version: 3,
  motivo: 'Huelga o paro del personal',
  tituloNoticia: 'Vuelo 1005 cancelado por fuerza mayor',
  sinVentana: false,
  compradoresAvisados: 2,
  reservasPendientes: 2,
  reservasReembolsadas: 0,
  tiquetesReembolsados: 0,
  totalReembolsado: '0',
  reservasSinPagarCanceladas: 1,
  promocionesDesactivadas: 0,
};

const error409 = (codigo: string, mensaje: string) =>
  new HttpErrorResponse({ status: 409, error: { estadoHttp: 409, codigo, mensaje } });

// Margen amplio: con la máquina cargada (varios archivos en paralelo), el diálogo tarda en pintar.
vi.setConfig({ testTimeout: 20000 });
const esperar = <T>(comprobar: () => T | Promise<T>): Promise<T> =>
  vi.waitFor(comprobar, { timeout: 4000, interval: 25 });

describe('DialogoFuerzaMayor', () => {
  const ventas = vi.fn();
  const confirmar = vi.fn();

  // El último: los diálogos de pruebas anteriores pueden seguir cerrándose.
  const contenedor = () => Array.from(document.querySelectorAll('mat-dialog-container')).at(-1);
  const texto = () => (contenedor()?.textContent ?? '').replace(/\s+/g, ' ');
  const boton = (t: string) =>
    Array.from(contenedor()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find((b) =>
      b.textContent?.includes(t),
    );

  async function abrir(datos: FilaVuelo = fila, esperarCarga = true) {
    TestBed.configureTestingModule({
      providers: [
        { provide: VuelosApiService, useValue: { ventas } },
        { provide: FuerzaMayorApiService, useValue: { confirmar } },
      ],
    });
    const ref = TestBed.inject(MatDialog).open<
      DialogoFuerzaMayor,
      unknown,
      ResultadoDialogoFuerzaMayor
    >(DialogoFuerzaMayor, { data: { fila: datos } });
    const cerrado = vi.fn();
    ref.afterClosed().subscribe(cerrado);
    await esperar(() => expect(document.querySelector('mat-dialog-container')).not.toBeNull());
    if (esperarCarga) {
      await esperar(() => {
        expect(contenedor()?.querySelector('h2')?.textContent).toContain('por fuerza mayor');
        expect(contenedor()?.querySelector('mat-progress-bar')).toBeNull();
      });
    }
    return { ref, cerrado };
  }

  async function elegirMotivo(nombre: string) {
    contenedor()?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    await esperar(() => expect(document.querySelectorAll('mat-option').length).toBe(8));
    Array.from(document.querySelectorAll<HTMLElement>('mat-option'))
      .find((o) => o.textContent?.includes(nombre))
      ?.click();
    await esperar(() =>
      expect(contenedor()?.querySelector('.mat-mdc-select-value-text')?.textContent).toContain(
        nombre,
      ),
    );
  }

  async function escribir(valor: string) {
    const campo = contenedor()?.querySelector<HTMLTextAreaElement>('textarea');
    campo!.value = valor;
    campo!.dispatchEvent(new Event('input'));
    await esperar(() => expect(texto()).toContain(`${valor.trim().length}/300`));
  }

  afterEach(() => TestBed.inject(MatDialog).closeAll());

  beforeEach(() => {
    ventas.mockReset();
    confirmar.mockReset();
  });

  it('F2.1: muestra los conteos y «Cancelar el vuelo» no se habilita sin motivo', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    await abrir();
    expect(ventas).toHaveBeenCalledWith(1005);
    expect(texto()).toContain('Cancelar el vuelo 1005 por fuerza mayor');
    expect(texto()).toContain('175 tiquetes pagados');
    expect(texto()).toContain('40 compras afectadas');
    expect(texto()).toContain('6 reservas sin pagar');
    expect(boton('Cancelar el vuelo')?.disabled).toBe(true);
    expect(boton('Volver')?.disabled).toBe(false);
    expect(contenedor()?.querySelector('textarea')).toBeNull();
  });

  it('el selector ofrece los 8 motivos de E5, en orden', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    await abrir();
    contenedor()?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    await esperar(() => expect(document.querySelectorAll('mat-option').length).toBe(8));
    const opciones = Array.from(document.querySelectorAll('mat-option')).map((o) =>
      o.textContent?.trim(),
    );
    expect(opciones).toEqual([
      'Condiciones meteorológicas adversas',
      'Falla técnica o mantenimiento no programado',
      'Cierre del aeropuerto o del espacio aéreo',
      'Orden de una autoridad aeronáutica',
      'Huelga o paro del personal',
      'Emergencia de seguridad',
      'Desastre natural',
      'Otro',
    ]);
  });

  it('con ventana, el aviso dice que no se deshace y que se elige hasta 1 h antes (nacional)', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    await abrir();
    expect(texto()).toContain(
      'No se puede deshacer. Los compradores elegirán la solución hasta 1 h antes de la salida.',
    );
  });

  it('en un internacional el plazo es de 3 h', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    await abrir({ ...fila, tipo: 'INTERNACIONAL' });
    expect(texto()).toContain('hasta 3 h antes de la salida');
  });

  it('F2.1: sin ventana avisa del reembolso inmediato', async () => {
    ventas.mockResolvedValue({ ...ventasConVentana, sinVentana: true });
    await abrir();
    expect(texto()).toContain(
      'No se puede deshacer. Ya no queda tiempo para elegir: reembolsaremos todos los tiquetes pagados de inmediato.',
    );
    expect(texto()).not.toContain('Los compradores elegirán');
  });

  it('un motivo de la lista habilita el botón y confirma con la versión de la fila', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    confirmar.mockResolvedValue(resultado);
    const { cerrado } = await abrir();
    await elegirMotivo('Huelga');
    expect(boton('Cancelar el vuelo')?.disabled).toBe(false);
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalledWith(resultado));
    expect(confirmar).toHaveBeenCalledWith(1005, { version: 2, motivo: 'HUELGA' });
  });

  it('F2.2: «Otro» pide un texto de 10 a 300 caracteres, con contador y error en el campo', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    await abrir();
    await elegirMotivo('Otro');
    expect(contenedor()?.querySelector('textarea')).not.toBeNull();
    expect(texto()).toContain('0/300');
    expect(boton('Cancelar el vuelo')?.disabled).toBe(true);

    await escribir('  corto   ');
    expect(texto()).toContain('5/300');
    expect(boton('Cancelar el vuelo')?.disabled).toBe(true);
    contenedor()?.querySelector('textarea')?.dispatchEvent(new Event('blur'));
    await esperar(() => expect(texto()).toContain('Escribe el motivo, de 10 a 300 caracteres.'));

    await escribir('x'.repeat(301));
    expect(texto()).toContain('301/300');
    expect(boton('Cancelar el vuelo')?.disabled).toBe(true);

    await escribir('Cierre por la visita oficial');
    expect(boton('Cancelar el vuelo')?.disabled).toBe(false);
  });

  it('«Otro» envía el texto recortado en otroMotivo', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    confirmar.mockResolvedValue(resultado);
    const { cerrado } = await abrir();
    await elegirMotivo('Otro');
    await escribir('  Cierre por la visita oficial  ');
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalled());
    expect(confirmar).toHaveBeenCalledWith(1005, {
      version: 2,
      motivo: 'OTRO',
      otroMotivo: 'Cierre por la visita oficial',
    });
  });

  it('al cambiar de «Otro» a otro motivo no se envía el texto escrito', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    confirmar.mockResolvedValue(resultado);
    const { cerrado } = await abrir();
    await elegirMotivo('Otro');
    await escribir('Cierre por la visita oficial');
    await elegirMotivo('Desastre');
    expect(contenedor()?.querySelector('textarea')).toBeNull();
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalled());
    expect(confirmar).toHaveBeenCalledWith(1005, { version: 2, motivo: 'DESASTRE_NATURAL' });
  });

  it('mientras procesa muestra «Cancelando…», bloquea «Volver» y no se cierra con Escape', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    let terminar: (v: typeof resultado) => void = () => undefined;
    confirmar.mockReturnValue(new Promise((r) => (terminar = r)));
    const { ref, cerrado } = await abrir();
    await elegirMotivo('Huelga');
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(texto()).toContain('Cancelando…'));
    expect(boton('Volver')?.disabled).toBe(true);
    expect(ref.disableClose).toBe(true);
    expect(cerrado).not.toHaveBeenCalled();
    terminar(resultado);
    await esperar(() => expect(cerrado).toHaveBeenCalledWith(resultado));
  });

  it('409 VUELO_MODIFICADO: «El vuelo cambió, recarga.» y «Recargar lista» cierra con recargar', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    confirmar.mockRejectedValue(error409('VUELO_MODIFICADO', 'El vuelo cambió, recarga'));
    const { cerrado } = await abrir();
    await elegirMotivo('Huelga');
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(texto()).toContain('El vuelo cambió, recarga.'));
    expect(boton('Cancelar el vuelo')).toBeUndefined();
    boton('Recargar lista')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalledWith('recargar'));
  });

  it('409 VUELO_SIN_VENTAS: muestra el mensaje del servidor y «Volver» recarga la lista', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    confirmar.mockRejectedValue(
      error409('VUELO_SIN_VENTAS', 'Este vuelo no tiene ventas. Usa «Cancelar vuelo».'),
    );
    const { cerrado } = await abrir();
    await elegirMotivo('Huelga');
    boton('Cancelar el vuelo')?.click();
    await esperar(() =>
      expect(texto()).toContain('Este vuelo no tiene ventas. Usa «Cancelar vuelo».'),
    );
    boton('Volver')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalledWith('recargar'));
  });

  it('error de red al confirmar: mensaje y se puede reintentar', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    confirmar.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
    );
    confirmar.mockResolvedValue(resultado);
    const { cerrado } = await abrir();
    await elegirMotivo('Huelga');
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(texto()).toContain('No hay conexión con el servidor.'));
    await esperar(() => expect(boton('Cancelar el vuelo')?.disabled).toBe(false));
    boton('Cancelar el vuelo')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalledWith(resultado));
    expect(confirmar).toHaveBeenCalledTimes(2);
  });

  it('«Volver» no devuelve nada ni cancela', async () => {
    ventas.mockResolvedValue(ventasConVentana);
    const { cerrado } = await abrir();
    boton('Volver')?.click();
    await esperar(() => expect(cerrado).toHaveBeenCalled());
    expect(cerrado.mock.calls[0][0]).toBeUndefined();
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('con error al consultar las ventas, la acción sigue inactiva y se puede reintentar', async () => {
    ventas.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
    );
    await abrir();
    await esperar(() => expect(texto()).toContain('No se pudieron consultar las ventas'));
    expect(boton('Cancelar el vuelo')?.disabled).toBe(true);
    ventas.mockResolvedValue({ ...ventasConVentana, tiquetesPagados: 2 });
    boton('Reintentar')?.click();
    await esperar(() => expect(texto()).toContain('2 tiquetes pagados'));
  });

  it('singular en los conteos de uno', async () => {
    ventas.mockResolvedValue({
      tiquetesPagados: 1,
      reservasSinPagar: 1,
      reservasPagadas: 1,
      sinVentana: false,
    });
    await abrir();
    expect(texto()).toContain('1 tiquete pagado');
    expect(texto()).toContain('1 compra afectada');
    expect(texto()).toContain('1 reserva sin pagar');
  });

  it('mientras carga muestra progreso', async () => {
    let resolver: (v: VentasVuelo) => void = () => undefined;
    ventas.mockReturnValue(new Promise((r) => (resolver = r)));
    await abrir(fila, false);
    await esperar(() => expect(contenedor()?.querySelector('mat-progress-bar')).not.toBeNull());
    resolver(ventasConVentana);
  });
});
