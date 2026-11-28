import { CompraLista, HistorialItem, Reserva, ReservaLista } from '../modelos/reserva';

/** Datos de ejemplo para las pruebas de las pantallas de reservas (no se usan en la aplicación). */

export const hora = (fecha: string, h: string, ciudad: string) => ({
  instante: '2026-11-26T11:40:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

export function reserva(parcial: Partial<Reserva> = {}): Reserva {
  return {
    id: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
    codigo: 'R000123',
    etiqueta: 'RESERVADA',
    vuelo: {
      codigo: 1055,
      tipo: 'NACIONAL',
      origen: 'Medellín',
      destino: 'Bogotá',
      salida: hora('26/11/2026', '06:40', 'Medellín'),
      llegada: hora('26/11/2026', '07:45', 'Bogotá'),
      duracionMinutos: 65,
    },
    clase: 'ECONOMICA',
    viajeros: [
      {
        idTiquete: 't1',
        nombres: 'Camila',
        apellidos: 'Restrepo Gil',
        tipoDocumento: 'CEDULA_CIUDADANIA',
        documento: '1088254763',
        solucion: null,
        silla: null,
        checkin: null,
      },
      {
        idTiquete: 't2',
        nombres: 'Julián David',
        apellidos: 'Restrepo Gil',
        tipoDocumento: 'PASAPORTE',
        documento: 'PE084512',
        solucion: null,
        silla: null,
        checkin: null,
      },
    ],
    precioTiquete: '153000',
    porcentajeDescuento: 10,
    pasajeros: 2,
    total: '306000',
    fechaCreacion: '2026-11-16T14:41:00.000Z',
    // 14:41 UTC = 09:41 en Colombia
    fechaVencimiento: '2026-11-17T14:41:00.000Z',
    fechaCancelacion: null,
    fechaPago: null,
    costoTiquete: '170000',
    precioActualTiquete: null,
    puedeCancelar: true,
    puedePagar: true,
    movimientos: [],
    esCompra: false,
    cancelacionCompra: null,
    cancelacionCliente: null,
    cancelacionAerolinea: null,
    origen: null,
    solucion: null,
    reembolsoAutomatico: null,
    ...parcial,
  };
}

export function reservaLista(parcial: Partial<ReservaLista> = {}): ReservaLista {
  return {
    id: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
    codigo: 'R000123',
    vuelo: {
      codigo: 1055,
      origen: 'Medellín',
      destino: 'Bogotá',
      salida: hora('26/11/2026', '06:40', 'Medellín'),
    },
    clase: 'ECONOMICA',
    pasajeros: 2,
    total: '306000',
    fechaVencimiento: '2026-11-17T14:41:00.000Z',
    venceHoy: false,
    ...parcial,
  };
}

export function compraLista(parcial: Partial<CompraLista> = {}): CompraLista {
  return {
    id: 'c1',
    codigo: 'R000200',
    vuelo: reservaLista().vuelo,
    clase: 'ECONOMICA',
    pasajeros: 2,
    total: '306000',
    cancelable: true,
    etiqueta: 'PAGADA',
    plazoSolucion: null,
    checkin: { estado: 'NO_APLICA', apertura: null, conCheckin: false, pasabordos: [] },
    ...parcial,
  };
}

export function historialItem(parcial: Partial<HistorialItem> = {}): HistorialItem {
  return {
    id: 'h1',
    codigo: 'R000300',
    etiqueta: 'REALIZADA',
    vuelo: reservaLista().vuelo,
    clase: 'ECONOMICA',
    pasajeros: 2,
    total: '306000',
    ...parcial,
  };
}
