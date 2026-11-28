import { hora } from '../reservas/reservas-prueba';
import { ResumenCheckin, ViajeroCheckin } from './check-in.modelos';

/** Datos de ejemplo para las pruebas del check-in (no se usan en la aplicación). */

export function viajeroCheckin(parcial: Partial<ViajeroCheckin> = {}): ViajeroCheckin {
  return {
    idTiquete: 't1',
    nombre: 'Camila Restrepo Gil',
    estado: 'ELEGIBLE',
    motivo: null,
    silla: null,
    cambioSillaUsado: false,
    ...parcial,
  };
}

export function resumenCheckin(parcial: Partial<ResumenCheckin> = {}): ResumenCheckin {
  return {
    token: 'token-1',
    modalidad: 'RAPIDO',
    reserva: { id: 'r1', codigo: 'R000123', clase: 'ECONOMICA' },
    vuelo: {
      codigo: 1032,
      tipo: 'NACIONAL',
      origen: 'Pereira',
      destino: 'Bogotá',
      salida: hora('29/11/2026', '10:30', 'Pereira'),
      llegada: hora('29/11/2026', '11:25', 'Bogotá'),
      duracionMinutos: 55,
    },
    estado: 'DISPONIBLE',
    apertura: hora('28/11/2026', '10:30', 'Pereira'),
    cierre: hora('29/11/2026', '09:30', 'Pereira'),
    viajeros: [
      viajeroCheckin({ idTiquete: 't1', nombre: 'Camila Restrepo Gil' }),
      viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos' }),
      viajeroCheckin({
        idTiquete: 't3',
        nombre: 'Andrés Felipe Restrepo Gil',
        estado: 'HECHO',
        silla: '12B',
      }),
    ],
    autocompletar: null,
    ...parcial,
  };
}
