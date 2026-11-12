import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import {
  CIUDADES_DEMO,
  CLIENTES_DEMO,
  CLIENTE_COMPRADOR_DEMO,
  DOMINIO_DEMO,
  IMAGENES_DEMO,
  SALDO_TARJETA_DEMO,
  TIQUETES_POR_RESERVA,
  VUELOS_DEMO,
  compradoresDemo,
  documentoDemo,
  reservasDemo,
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
    // 120 + 22 pagados y 2 + 1 reservados dejan 3 y 2 cupos (los de la 010).
    expect(vuelo(11).ventas).toEqual({ economica: 120, primera: 22 });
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

  describe('reservasDemo (011)', () => {
    const reservas = reservasDemo();
    const deVuelo = (n: number, estado?: 'PAGADA' | 'RESERVADA') =>
      reservas.filter(
        (r) =>
          r.numeroVuelo === n &&
          r.indiceOrigen === undefined &&
          (!estado || r.estado === estado),
      );
    const tiquetes = (
      n: number,
      estado: 'PAGADA' | 'RESERVADA',
      clase?: Clase,
    ) =>
      deVuelo(n, estado)
        .flatMap((r) => r.tiquetes)
        .filter((t) => !clase || t.clase === clase).length;

    it('el saldo de las tarjetas es de 500.000.000', () => {
      expect(SALDO_TARJETA_DEMO).toBe(500_000_000);
    });

    it('el vuelo agotado reparte 150 tiquetes en 30 reservas, un comprador cada una', () => {
      expect(deVuelo(25, 'PAGADA')).toHaveLength(30);
      expect(tiquetes(25, 'PAGADA')).toBe(150);
      expect(new Set(deVuelo(25).map((r) => r.comprador)).size).toBe(30);
    });

    it('cada reserva de venta tiene de 1 a 5 tiquetes de una sola clase', () => {
      for (const r of reservas.filter((x) => x.tiquetes.length > 0)) {
        expect(r.tiquetes.length).toBeLessThanOrEqual(TIQUETES_POR_RESERVA);
      }
      for (const n of [10, 11, 19, 22, 25]) {
        for (const r of deVuelo(n, 'PAGADA')) {
          expect(new Set(r.tiquetes.map((t) => t.clase)).size).toBe(1);
        }
      }
    });

    it('reproduce las ventas de cada vuelo', () => {
      expect(tiquetes(10, 'PAGADA', Clase.ECONOMICA)).toBe(4);
      expect(tiquetes(10, 'PAGADA', Clase.PRIMERA)).toBe(2);
      // 11: ocupados 122 y 23 entre pagados y reservados (cupos 3 y 2).
      expect(
        tiquetes(11, 'PAGADA', Clase.ECONOMICA) +
          tiquetes(11, 'RESERVADA', Clase.ECONOMICA),
      ).toBe(122);
      expect(
        tiquetes(11, 'PAGADA', Clase.PRIMERA) +
          tiquetes(11, 'RESERVADA', Clase.PRIMERA),
      ).toBe(23);
      expect(tiquetes(22, 'PAGADA', Clase.PRIMERA)).toBe(25);
      expect(tiquetes(22, 'PAGADA', Clase.ECONOMICA)).toBe(0);
    });

    it('T5 / HU-12: al menos dos vuelos con pagados y reservados vigentes en ambas clases', () => {
      for (const n of [11, 24]) {
        for (const estado of ['PAGADA', 'RESERVADA'] as const) {
          expect(tiquetes(n, estado, Clase.ECONOMICA)).toBeGreaterThan(0);
          expect(tiquetes(n, estado, Clase.PRIMERA)).toBeGreaterThan(0);
        }
      }
      expect(deVuelo(24, 'RESERVADA')).toHaveLength(3);
    });

    it('T5 / HU-12: el vuelo 19 tiene la primera llena (candidato sin cupo) y el 25 está lleno', () => {
      expect(tiquetes(19, 'PAGADA', Clase.PRIMERA)).toBe(25);
      expect(tiquetes(25, 'PAGADA', Clase.PRIMERA)).toBe(25);
      expect(tiquetes(25, 'PAGADA', Clase.ECONOMICA)).toBe(125);
    });

    it('HU12-V7: el vuelo 15 solo tiene dos reservas RESERVADA', () => {
      expect(deVuelo(15)).toHaveLength(2);
      expect(deVuelo(15).every((r) => r.estado === 'RESERVADA')).toBe(true);
    });

    it('HU12-V3: una reserva con un adulto en primera y un menor en económica', () => {
      const mixta = deVuelo(24, 'PAGADA').find((r) =>
        r.tiquetes.some((t) => t.menor),
      )!;
      expect(mixta.tiquetes.map((t) => [t.clase, t.menor])).toEqual([
        [Clase.PRIMERA, false],
        [Clase.ECONOMICA, true],
      ]);
    });

    it('la cancelación sembrada del vuelo 4: reserva de origen reubicada al 1 y reserva derivada con los mismos viajeros', () => {
      const origen = reservas.findIndex(
        (r) => r.numeroVuelo === 4 && r.estado === 'PAGADA',
      );
      expect(origen).toBeGreaterThanOrEqual(0);
      expect(reservas[origen]).toMatchObject({
        comprador: CLIENTE_COMPRADOR_DEMO,
        reubicadaAVuelo: 1,
      });
      expect(reservas[origen].tiquetes).toHaveLength(2);
      const derivada = reservas.find((r) => r.indiceOrigen === origen)!;
      expect(derivada).toMatchObject({
        numeroVuelo: 1,
        estado: 'PAGADA',
        comprador: CLIENTE_COMPRADOR_DEMO,
      });
      expect(derivada.tiquetes.map((t) => t.documento)).toEqual(
        reservas[origen].tiquetes.map((t) => t.documento),
      );
      // Vuelo 4: CANCELADO, con ruta que comparte origen con el 1.
      expect(vuelo(4).origen).toBe(vuelo(1).origen);
      expect(vuelo(4).destino).not.toBe(vuelo(1).destino);
    });

    it('candidatos de T5 para el vuelo 24: 19 y 20 para reprogramar, 6 y 23 para reubicar', () => {
      const v24 = vuelo(24);
      for (const n of [19, 20]) {
        expect([vuelo(n).origen, vuelo(n).destino]).toEqual([
          v24.origen,
          v24.destino,
        ]);
      }
      expect(vuelo(6).destino).toBe(v24.destino);
      expect(vuelo(23).origen).toBe(v24.origen);
      expect(vuelo(6).origen).not.toBe(v24.origen);
      expect(vuelo(23).destino).not.toBe(v24.destino);
    });

    describe('RF-20, RF-26 y RF-27 (Clarificación 2)', () => {
      it('RF-20: ningún cliente pasa de 5 tiquetes PAGADOS en un mismo vuelo', () => {
        const cuenta = new Map<string, number>();
        for (const r of reservas.filter((x) => x.estado === 'PAGADA')) {
          const llave = `${r.comprador}|${r.numeroVuelo}`;
          cuenta.set(llave, (cuenta.get(llave) ?? 0) + r.tiquetes.length);
        }
        expect(Math.max(...cuenta.values())).toBeLessThanOrEqual(5);
      });

      it('RF-26: ningún viajero se repite en un vuelo para un mismo cliente', () => {
        const vistos = new Set<string>();
        for (const r of reservas) {
          for (const t of r.tiquetes) {
            const llave = `${r.comprador}|${r.numeroVuelo}|${t.documento}`;
            expect(vistos.has(llave)).toBe(false);
            vistos.add(llave);
          }
        }
      });

      it('RF-27: ningún menor viaja sin un adulto en su reserva', () => {
        const conMenor = reservas.filter((r) =>
          r.tiquetes.some((t) => t.menor),
        );
        expect(conMenor.length).toBeGreaterThan(0);
        for (const r of conMenor) {
          expect(r.tiquetes.some((t) => !t.menor)).toBe(true);
        }
      });

      it('cada reserva sin origen tiene su propio comprador y los compradores generados son únicos', () => {
        const originales = reservas.filter(
          (r) =>
            r.indiceOrigen === undefined &&
            r.comprador !== CLIENTE_COMPRADOR_DEMO,
        );
        expect(new Set(originales.map((r) => r.comprador)).size).toBe(
          originales.length,
        );
        const compradores = compradoresDemo(reservas);
        expect(compradores).toHaveLength(originales.length);
        expect(new Set(compradores.map((c) => c.dni)).size).toBe(
          compradores.length,
        );
        expect(new Set(compradores.map((c) => c.numeroTarjeta)).size).toBe(
          compradores.length,
        );
        for (const c of compradores) {
          expect(c.correo.endsWith(DOMINIO_DEMO)).toBe(true);
          expect(c.usuario.length).toBeLessThanOrEqual(30);
          expect(c.numeroTarjeta).toHaveLength(16);
        }
      });

      it('cada viajero (documento) es una sola persona: solo se repite en la reserva derivada', () => {
        const porDocumento = new Map<string, number>();
        for (const r of reservas.filter((x) => x.indiceOrigen === undefined)) {
          for (const t of r.tiquetes) {
            porDocumento.set(
              t.documento,
              (porDocumento.get(t.documento) ?? 0) + 1,
            );
          }
        }
        expect(Math.max(...porDocumento.values())).toBe(1);
      });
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
