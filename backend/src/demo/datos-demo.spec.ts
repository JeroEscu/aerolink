import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import {
  CIUDADES_DEMO,
  CLIENTES_DEMO,
  DOMINIO_DEMO,
  IMAGENES_DEMO,
  TIQUETES_POR_RESERVA,
  VUELOS_DEMO,
  documentoDemo,
  lotesDeReservas,
  salidaDemo,
} from './datos-demo';

const vuelo = (n: number) => VUELOS_DEMO.find((v) => v.numero === n)!;
const EXTRANJERAS = [
  'Madrid',
  'Londres',
  'Nueva York',
  'Buenos Aires',
  'Miami',
];

describe('datos de seed:demo', () => {
  it('son 25 vuelos numerados de 1 a 25 en orden', () => {
    expect(VUELOS_DEMO.map((v) => v.numero)).toEqual(
      Array.from({ length: 25 }, (_, i) => i + 1),
    );
  });

  it('cada vuelo tiene ruta con ciudades distintas, costos válidos y primera >= económica', () => {
    for (const v of VUELOS_DEMO) {
      expect(v.origen).not.toBe(v.destino);
      expect(Number.isInteger(v.costoEconomica)).toBe(true);
      expect(v.costoEconomica).toBeGreaterThan(0);
      expect(v.costoPrimera).toBeGreaterThanOrEqual(v.costoEconomica);
      expect(v.costoPrimera).toBeLessThanOrEqual(99_999_999);
      for (const p of v.promociones) {
        expect(p.porcentaje).toBeGreaterThanOrEqual(1);
        expect(p.porcentaje).toBeLessThanOrEqual(90);
      }
      // Salida: o día y hora, o minutos desde ahora.
      expect(
        v.enMinutos !== undefined || (v.dia !== undefined && !!v.hora),
      ).toBe(true);
    }
  });

  it('una ruta nunca une dos ciudades del exterior', () => {
    for (const v of VUELOS_DEMO) {
      expect(
        EXTRANJERAS.includes(v.origen) && EXTRANJERAS.includes(v.destino),
      ).toBe(false);
    }
    expect(CIUDADES_DEMO).toHaveLength(new Set(CIUDADES_DEMO).size);
  });

  it('trae nacionales e internacionales', () => {
    const internacionales = VUELOS_DEMO.filter(
      (v) => EXTRANJERAS.includes(v.origen) || EXTRANJERAS.includes(v.destino),
    );
    expect(internacionales.length).toBeGreaterThanOrEqual(8);
    expect(VUELOS_DEMO.length - internacionales.length).toBeGreaterThan(10);
  });

  it('incluye las variantes de T5', () => {
    // REALIZADO, CANCELADO con promoción desactivada y uno que sale en minutos.
    expect(vuelo(2).estado).toBe(EstadoVuelo.REALIZADO);
    expect(vuelo(4).estado).toBe(EstadoVuelo.CANCELADO);
    expect(vuelo(4).promociones).toEqual([{ porcentaje: 15, activa: false }]);
    expect(vuelo(3).enMinutos).toBe(20);
    // Promociones: activas, y 25 % activa con 10 % desactivada.
    expect(vuelo(13).promociones).toEqual(
      expect.arrayContaining([
        { porcentaje: 25, activa: true },
        { porcentaje: 10, activa: false },
      ]),
    );
    expect(
      VUELOS_DEMO.filter((v) => v.promociones.some((p) => p.activa)).length,
    ).toBeGreaterThanOrEqual(5);
    // Ventas.
    expect(vuelo(10).ventas).toEqual({ economica: 4, primera: 2 });
    expect(vuelo(11).ventas).toEqual({ economica: 125 - 3, primera: 25 - 2 });
    expect(vuelo(22).ventas).toEqual({ economica: 0, primera: 25 });
    expect(vuelo(25).ventas).toEqual({ economica: 125, primera: 25 });
  });

  it('los 6 últimos son vuelos programados con salida futura, para los destacados', () => {
    const ultimos = VUELOS_DEMO.slice(-6);
    expect(ultimos.map((v) => v.numero)).toEqual([20, 21, 22, 23, 24, 25]);
    for (const v of ultimos) {
      expect(v.estado).toBe(EstadoVuelo.PROGRAMADO);
      expect(v.enMinutos).toBeUndefined();
      expect(v.dia).toBeGreaterThanOrEqual(1);
    }
  });

  it('tres vuelos llevan imagen de muestra, cada una distinta', () => {
    const conImagen = VUELOS_DEMO.filter((v) => v.imagen);
    expect(conImagen.map((v) => [v.numero, v.imagen])).toEqual([
      [1, 'vuelo1.jpg'],
      [8, 'vuelo2.jpg'],
      [24, 'vuelo3.jpg'],
    ]);
    expect(IMAGENES_DEMO).toHaveLength(3);
  });

  it('dos clientes de prueba con correo @example.test y datos únicos', () => {
    expect(CLIENTES_DEMO.map((c) => c.usuario)).toEqual([
      'camila.demo',
      'andres.demo',
    ]);
    for (const c of CLIENTES_DEMO) {
      expect(c.correo.endsWith(DOMINIO_DEMO)).toBe(true);
      expect(c.usuario.length).toBeLessThanOrEqual(30);
    }
    expect(new Set(CLIENTES_DEMO.map((c) => c.dni)).size).toBe(2);
    expect(new Set(CLIENTES_DEMO.map((c) => c.numeroTarjeta)).size).toBe(2);
  });

  describe('lotesDeReservas', () => {
    const lotes = lotesDeReservas();
    const deVuelo = (n: number) => lotes.filter((l) => l.numeroVuelo === n);
    const tiquetes = (n: number, clase?: Clase) =>
      deVuelo(n)
        .filter((l) => !clase || l.clase === clase)
        .reduce((s, l) => s + l.cantidad, 0);

    it('el vuelo agotado reparte 150 tiquetes en 30 reservas', () => {
      expect(deVuelo(25)).toHaveLength(30);
      expect(tiquetes(25)).toBe(150);
    });

    it('cada reserva tiene de 1 a 5 tiquetes de una sola clase', () => {
      for (const l of lotes) {
        expect(l.cantidad).toBeGreaterThanOrEqual(1);
        expect(l.cantidad).toBeLessThanOrEqual(TIQUETES_POR_RESERVA);
      }
    });

    it('reproduce las ventas de cada vuelo y solo ellas', () => {
      expect(tiquetes(10, Clase.ECONOMICA)).toBe(4);
      expect(tiquetes(10, Clase.PRIMERA)).toBe(2);
      expect(tiquetes(11, Clase.ECONOMICA)).toBe(122);
      expect(tiquetes(11, Clase.PRIMERA)).toBe(23);
      expect(tiquetes(22, Clase.ECONOMICA)).toBe(0);
      expect(tiquetes(22, Clase.PRIMERA)).toBe(25);
      expect(new Set(lotes.map((l) => l.numeroVuelo))).toEqual(
        new Set([10, 11, 22, 25]),
      );
    });

    it('documentoDemo numera DEMO000001, DEMO000002…', () => {
      expect(documentoDemo(1)).toBe('DEMO000001');
      expect(documentoDemo(326)).toBe('DEMO000326');
    });
  });

  describe('salidaDemo', () => {
    // 2026-11-10 15:00 UTC = 10:00 en Bogotá.
    const ahora = new Date('2026-11-10T15:00:00Z');

    it('día relativo y hora local de la zona del origen', () => {
      expect(salidaDemo(vuelo(1), 'America/Bogota', ahora).toISOString()).toBe(
        '2026-11-11T12:00:00.000Z',
      ); // D+1 07:00 en UTC-5
      expect(salidaDemo(vuelo(2), 'America/Bogota', ahora).toISOString()).toBe(
        '2026-11-08T14:00:00.000Z',
      ); // D-2 09:00
    });

    it('«hoy» se mide en la zona del origen, no en UTC', () => {
      // 02:00 UTC del 11 es todavía el 10 en Bogotá y Nueva York.
      const tarde = new Date('2026-11-11T02:00:00Z');
      expect(
        salidaDemo(vuelo(9), 'America/New_York', tarde).toISOString(),
      ).toBe('2026-11-19T04:10:00.000Z'); // 18 nov 23:10 en UTC-5
    });

    it('ahora + minutos', () => {
      expect(salidaDemo(vuelo(3), 'America/Bogota', ahora).toISOString()).toBe(
        '2026-11-10T15:20:00.000Z',
      );
    });
  });
});
