import { CandidatoSolucionVuelo, ViajeroSolucion } from '../../../core/modelos/fuerza-mayor';
import { opcionesDeVuelo, textoFaltan } from './opciones-vuelo';

const salida = {
  instante: 'x',
  fecha: '17/11/2026',
  hora: '18:45',
  ciudad: 'Bogotá',
  zona: 'UTC-5',
};

const candidato = (
  codigo: number,
  accion: 'REPROGRAMAR' | 'REUBICAR',
  eco: number,
  pri: number,
): CandidatoSolucionVuelo => ({
  codigo,
  origen: 'Bogotá',
  destino: 'Medellín',
  tipo: 'NACIONAL',
  salida,
  accion,
  cupos: { ECONOMICA: eco, PRIMERA: pri },
});

const viajero = (
  idTiquete: string,
  clase: 'ECONOMICA' | 'PRIMERA',
  vuelosNoDisponibles: number[] = [],
): ViajeroSolucion => ({
  idTiquete,
  nombres: 'Nombre',
  apellidos: idTiquete,
  menor: false,
  edad: 30,
  clase,
  precioPagado: '157250',
  vuelosNoDisponibles,
});

describe('opcionesDeVuelo (V10, clarificación 8c)', () => {
  const candidatos = [
    candidato(1009, 'REUBICAR', 38, 38),
    candidato(1015, 'REUBICAR', 5, 0),
    candidato(1020, 'REPROGRAMAR', 5, 5),
  ];

  it('solo ofrece los de la acción elegida y marca sin cupo el de la clase vacía', () => {
    const opciones = opcionesDeVuelo(candidatos, 'REUBICAR', [viajero('t1', 'PRIMERA')]);
    expect(opciones.map((o) => o.candidato.codigo)).toEqual([1009, 1015]);
    expect(opciones[0]).toMatchObject({ sinCupo: false, detalle: '38 libres en primera' });
    expect(opciones[1]).toMatchObject({ sinCupo: true, detalle: 'Sin cupos en primera' });
  });

  it('usa el singular con un solo cupo', () => {
    const opciones = opcionesDeVuelo([candidato(1020, 'REPROGRAMAR', 1, 5)], 'REPROGRAMAR', [
      viajero('t1', 'ECONOMICA'),
    ]);
    expect(opciones[0].detalle).toBe('1 libre en económica');
  });

  it('RF-20 y J4: no ofrece los vuelos que ese viajero no puede usar', () => {
    const opciones = opcionesDeVuelo(candidatos, 'REUBICAR', [viajero('t1', 'PRIMERA', [1009])]);
    expect(opciones.map((o) => o.candidato.codigo)).toEqual([1015]);
  });

  it('con varios viajeros (menor) oculta el vuelo que no sirve a alguno y suma sus clases', () => {
    const opciones = opcionesDeVuelo(candidatos, 'REUBICAR', [
      viajero('t1', 'ECONOMICA', [1009]),
      viajero('t2', 'PRIMERA'),
    ]);
    expect(opciones.map((o) => o.candidato.codigo)).toEqual([1015]);
    expect(opciones[0]).toMatchObject({
      sinCupo: true,
      detalle: 'Sin cupos en primera',
    });
    const dos = opcionesDeVuelo(candidatos, 'REPROGRAMAR', [
      viajero('t1', 'ECONOMICA'),
      viajero('t2', 'PRIMERA'),
    ]);
    expect(dos[0].detalle).toBe('5 libres en económica · 5 libres en primera');
  });

  it('sin candidatos de la acción, la lista queda vacía', () => {
    expect(opcionesDeVuelo([candidato(1020, 'REPROGRAMAR', 5, 5)], 'REUBICAR', [])).toEqual([]);
  });
});

describe('textoFaltan', () => {
  it('«Faltan N viajeros», «Falta 1 viajero» o nada', () => {
    expect(textoFaltan(3)).toBe('Faltan 3 viajeros');
    expect(textoFaltan(1)).toBe('Falta 1 viajero');
    expect(textoFaltan(0)).toBeNull();
  });
});
