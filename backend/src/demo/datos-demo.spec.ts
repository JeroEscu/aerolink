import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import {
  ACTIVIDAD_RECOMENDACIONES_DEMO,
  ADMIN_DEMO,
  CIUDADES_DEMO,
  CLIENTE_RECOMENDACIONES_DEMO,
  CLIENTES_DEMO,
  CLIENTE_COMPRADOR_DEMO,
  fechaCancelacionDemo,
  DOMINIO_DEMO,
  IMAGENES_DEMO,
  LAURA,
  MENSAJES_DEMO,
  RECARGA_INICIAL_DEMO,
  TIQUETES_POR_RESERVA,
  VUELOS_DEMO,
  compraCheckInDemo,
  compradoresDemo,
  documentoDemo,
  fechaNacimientoDemo,
  reservasDemo,
  salidaDemo,
  vencimientoTarjetaDemo,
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
  it('son 31 vuelos numerados de 1 a 31 en orden', () => {
    expect(VUELOS_DEMO.map((v) => v.numero)).toEqual(
      Array.from({ length: 31 }, (_, i) => i + 1),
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

  it('los 6 últimos visibles (20 a 25) son vuelos programados con salida futura; el inicio muestra 19 a 24 porque el 25 queda agotado (O6); el 26 sale en minutos y el 27 y el 28 están cancelados (020)', () => {
    const ultimos = VUELOS_DEMO.slice(-12, -6);
    expect(ultimos.map((v) => v.numero)).toEqual([20, 21, 22, 23, 24, 25]);
    for (const v of ultimos) {
      expect(v.estado).toBe(EstadoVuelo.PROGRAMADO);
      expect(v.enMinutos).toBeUndefined();
      expect(v.dia).toBeGreaterThanOrEqual(1);
    }
  });

  it('022, CL3: los vuelos 29 (en 3 días), 30 (en 20 h) y 31 (en 40 min) son nacionales programados y solo el 30 tiene compra pagada de 3 viajeros', () => {
    expect(vuelo(29)).toMatchObject({
      dia: 3,
      origen: 'Cali',
      destino: 'Medellín',
    });
    expect(vuelo(30).enMinutos).toBe(20 * 60);
    expect(vuelo(31).enMinutos).toBe(40);
    for (const n of [29, 30, 31]) {
      expect(vuelo(n).estado).toBe(EstadoVuelo.PROGRAMADO);
      expect(EXTRANJERAS).not.toContain(vuelo(n).origen);
      expect(EXTRANJERAS).not.toContain(vuelo(n).destino);
    }
    const reservas = reservasDemo();
    expect(reservas.filter((r) => r.numeroVuelo === 29)).toHaveLength(0);
    expect(reservas.filter((r) => r.numeroVuelo === 31)).toHaveLength(0);
    const compra = compraCheckInDemo(reservas);
    expect(compra.numeroVuelo).toBe(30);
    expect(compra.estado).toBe('PAGADA');
    expect(compra.tiquetes).toHaveLength(3);
    expect(new Set(compra.tiquetes.map((t) => t.documento)).size).toBe(3);
    expect(compra.tiquetes.every((t) => !t.menor)).toBe(true);
    expect(reservas.filter((r) => r.numeroVuelo === 30)).toHaveLength(1);
  });

  it('dos vuelos llevan imagen propia de muestra; el vuelo 1 usa la de su destino', () => {
    const conImagen = VUELOS_DEMO.filter((v) => v.imagen);
    expect(conImagen.map((v) => [v.numero, v.imagen])).toEqual([
      [8, 'vuelo2.jpg'],
      [24, 'vuelo3.jpg'],
    ]);
    expect(IMAGENES_DEMO).toEqual(['vuelo2.jpg', 'vuelo3.jpg']);
  });

  it('cinco clientes de prueba con correo @example.test y datos únicos', () => {
    expect(CLIENTES_DEMO.map((c) => c.usuario)).toEqual([
      'camila.demo',
      'andres.demo',
      'laura.demo',
      'mateo.demo',
      'sofia.demo',
    ]);
    for (const c of CLIENTES_DEMO) {
      expect(c.correo.endsWith(DOMINIO_DEMO)).toBe(true);
      expect(c.usuario.length).toBeLessThanOrEqual(30);
    }
    expect(new Set(CLIENTES_DEMO.map((c) => c.dni)).size).toBe(5);
    expect(
      new Set(CLIENTES_DEMO.flatMap((c) => c.tarjetas.map((t) => t.numero)))
        .size,
    ).toBe(5);
  });

  describe('sofia.demo (026, recomendaciones)', () => {
    const sofia = CLIENTES_DEMO.find(
      (c) => c.usuario === CLIENTE_RECOMENDACIONES_DEMO,
    )!;
    const compras = reservasDemo().filter(
      (r) => r.comprador === CLIENTE_RECOMENDACIONES_DEMO,
    );

    it('tiene dos compras PAGADAS en un vuelo ya salido; en la primera viaja ella y en la segunda otra persona (J4)', () => {
      const { numeroVueloCompras } = ACTIVIDAD_RECOMENDACIONES_DEMO;
      expect(compras).toHaveLength(2);
      expect(vuelo(numeroVueloCompras).estado).toBe(EstadoVuelo.REALIZADO);
      for (const c of compras) {
        expect(c.estado).toBe('PAGADA');
        expect(c.numeroVuelo).toBe(numeroVueloCompras);
        expect(c.tiquetes).toHaveLength(1);
      }
      expect(compras[0].tiquetes[0].documento).toBe(sofia.dni);
      expect(compras[0].tiquetes[0].esComprador).toBe(true);
      expect(compras[1].tiquetes[0].documento).not.toBe(sofia.dni);
    });

    it('las compras son de más de 7 días (P8a), la inactividad de más de 24 h y hay 3 búsquedas de 90 días con ciudades que existen', () => {
      const a = ACTIVIDAD_RECOMENDACIONES_DEMO;
      expect(a.diasDesdeCompras).toBeGreaterThan(7);
      expect(a.horasSinActividad).toBeGreaterThan(24);
      expect(a.busquedas).toHaveLength(3);
      for (const b of a.busquedas) {
        expect(b.haceDias).toBeLessThan(90);
        expect(b.origen).not.toBe(b.destino);
      }
    });

    it('los destinos de las compras y las búsquedas tienen vuelos programados en la semilla', () => {
      const a = ACTIVIDAD_RECOMENDACIONES_DEMO;
      const compra = vuelo(a.numeroVueloCompras);
      const programados = VUELOS_DEMO.filter(
        (v) => v.estado === EstadoVuelo.PROGRAMADO,
      );
      const destinos = new Set(programados.map((v) => v.destino));
      const origenes = new Set(programados.map((v) => v.origen));
      expect(destinos.has(compra.destino)).toBe(true);
      expect(origenes.has(compra.origen)).toBe(true);
      for (const b of a.busquedas) {
        expect(destinos.has(b.destino) || origenes.has(b.origen)).toBe(true);
      }
    });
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

    it('cada tarjeta vigente se siembra con una RECARGA de 50.000.000', () => {
      expect(RECARGA_INICIAL_DEMO).toBe(50_000_000);
    });

    it('el vuelo agotado reparte 150 tiquetes en 30 reservas, un comprador cada una', () => {
      expect(deVuelo(25, 'PAGADA')).toHaveLength(30);
      expect(tiquetes(25, 'PAGADA')).toBe(150);
      expect(new Set(deVuelo(25, 'PAGADA').map((r) => r.comprador)).size).toBe(
        30,
      );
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
      // La eligió el comprador: no es un reembolso automático.
      expect(reservas[origen].reembolsadaAutomatica).toBeUndefined();
    });

    it('020: el vuelo 27 está cancelado con una reserva pendiente de solución y el plazo en días', () => {
      const v = vuelo(27);
      expect(v.estado).toBe(EstadoVuelo.CANCELADO);
      expect(v.cancelacionSembrada?.solucion).toBe('PENDIENTE');
      expect(v.dia).toBeGreaterThanOrEqual(2);
      const pendientes = reservas.filter((r) => r.numeroVuelo === 27);
      expect(pendientes).toHaveLength(1);
      expect(pendientes[0]).toMatchObject({
        estado: 'PAGADA',
        comprador: CLIENTE_COMPRADOR_DEMO,
      });
      expect(pendientes[0].tiquetes).toHaveLength(3);
      // Ni reubicada, ni derivada, ni reembolsada: espera la elección.
      expect(pendientes[0].reubicadaAVuelo).toBeUndefined();
      expect(pendientes[0].reembolsadaAutomatica).toBeUndefined();
      expect(
        reservas.some(
          (r) => r.indiceOrigen !== undefined && r.numeroVuelo === 27,
        ),
      ).toBe(false);
      // El vuelo 1 (misma ruta, programado) es su candidato para reprogramar.
      expect([v.origen, v.destino]).toEqual([
        vuelo(1).origen,
        vuelo(1).destino,
      ]);
      expect(vuelo(1).estado).toBe(EstadoVuelo.PROGRAMADO);
    });

    it('020: el vuelo 28 sale en menos de 1 h y su reserva se reembolsó sola, sin ventana', () => {
      const v = vuelo(28);
      expect(v.estado).toBe(EstadoVuelo.CANCELADO);
      expect(v.cancelacionSembrada?.solucion).toBe('REEMBOLSADA_AUTOMATICA');
      // Nacional: el plazo es la salida menos 1 h, y ya pasó al cancelar.
      expect(v.enMinutos).toBeLessThan(60);
      expect(EXTRANJERAS).not.toContain(v.origen);
      expect(EXTRANJERAS).not.toContain(v.destino);
      const reembolsadas = reservas.filter((r) => r.reembolsadaAutomatica);
      expect(reembolsadas).toHaveLength(1);
      expect(reembolsadas[0]).toMatchObject({
        numeroVuelo: 28,
        estado: 'PAGADA',
        comprador: CLIENTE_COMPRADOR_DEMO,
      });
      expect(reembolsadas[0].tiquetes).toHaveLength(2);
    });

    it('020: cada cancelación sembrada tiene motivo y solo los vuelos CANCELADO la traen', () => {
      for (const v of VUELOS_DEMO) {
        if (v.cancelacionSembrada) {
          expect(v.estado).toBe(EstadoVuelo.CANCELADO);
          expect(v.cancelacionSembrada.motivo.length).toBeGreaterThan(0);
        }
      }
      expect(
        VUELOS_DEMO.filter((v) => v.cancelacionSembrada).map((v) => [
          v.numero,
          v.cancelacionSembrada!.solucion,
        ]),
      ).toEqual([
        [4, 'REUBICADA'],
        [27, 'PENDIENTE'],
        [28, 'REEMBOLSADA_AUTOMATICA'],
      ]);
    });

    it('020: la fecha de la cancelación sembrada es un minuto antes de ahora (la misma para la noticia y los reembolsos)', () => {
      const ahora = new Date('2026-11-24T15:00:00Z');
      expect(fechaCancelacionDemo(ahora).toISOString()).toBe(
        '2026-11-24T14:59:00.000Z',
      );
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
            r.comprador !== CLIENTE_COMPRADOR_DEMO &&
            r.comprador !== LAURA.usuario &&
            r.comprador !== CLIENTE_RECOMENDACIONES_DEMO,
        );
        expect(new Set(originales.map((r) => r.comprador)).size).toBe(
          originales.length,
        );
        const compradores = compradoresDemo(reservas);
        expect(compradores).toHaveLength(originales.length);
        expect(new Set(compradores.map((c) => c.dni)).size).toBe(
          compradores.length,
        );
        expect(new Set(compradores.map((c) => c.tarjetas[0].numero)).size).toBe(
          compradores.length,
        );
        for (const c of compradores) {
          expect(c.correo.endsWith(DOMINIO_DEMO)).toBe(true);
          expect(c.usuario.length).toBeLessThanOrEqual(30);
          expect(c.tarjetas[0].numero).toHaveLength(16);
        }
      });

      it('cada viajero de prueba (DEMO…) es una sola persona; solo laura.demo repite su documento (un registro por tiquete)', () => {
        const porDocumento = new Map<string, number>();
        for (const r of reservas.filter((x) => x.indiceOrigen === undefined)) {
          for (const t of r.tiquetes.filter((x) => !x.esComprador)) {
            porDocumento.set(
              t.documento,
              (porDocumento.get(t.documento) ?? 0) + 1,
            );
          }
        }
        expect(Math.max(...porDocumento.values())).toBe(1);
      });
    });

    describe('Z3: laura.demo y mateo.demo (clarificaciones 13 a 16)', () => {
      const deLaura = reservas.filter((r) => r.comprador === LAURA.usuario);
      const caso = (numeroVuelo: number) =>
        deLaura.find((r) => r.numeroVuelo === numeroVuelo)!;
      const ahora = new Date('2026-11-16T15:00:00Z');

      it('Z3 completo: las seis reservas de Laura, cada una en su vuelo', () => {
        expect(
          deLaura.map((r) => [r.numeroVuelo, r.estado, r.tiquetes.length]),
        ).toEqual([
          [20, 'RESERVADA', 1],
          [6, 'VENCIDA', 2],
          [26, 'PAGADA', 1],
          [17, 'PAGADA', 2],
          [2, 'PAGADA', 1],
          [25, 'EN_CARRITO', 0],
        ]);
        expect(caso(20).creadaHaceMinutos).toBe(24 * 60 - 15);
        expect(caso(6).creadaHaceMinutos).toBe(3 * 24 * 60);
        expect(caso(2).tiquetes[0].clase).toBe(Clase.PRIMERA);
        expect(caso(17).tiquetes.map((t) => t.clase)).toEqual([
          Clase.ECONOMICA,
          Clase.ECONOMICA,
        ]);
        expect(caso(25)).toMatchObject({
          clase: Clase.ECONOMICA,
          cantidadPasajeros: 1,
        });
      });

      it('el primer viajero de cada reserva con tiquetes es Laura, con su documento (B2)', () => {
        for (const r of deLaura.filter((x) => x.estado !== 'EN_CARRITO')) {
          expect(r.tiquetes[0]).toMatchObject({
            esComprador: true,
            tipoDocumento: LAURA.tipoDocumento,
            documento: LAURA.dni,
          });
          expect(r.tiquetes.slice(1).every((t) => !t.esComprador)).toBe(true);
        }
        // Un registro de viajero por tiquete: nunca el mismo número dos veces.
        const numeros = deLaura.flatMap((r) =>
          r.tiquetes.map((t) => t.numeroViajero),
        );
        expect(new Set(numeros).size).toBe(numeros.length);
      });

      it('J3 y J4: nadie pasa de 5 tiquetes y ningún documento activo se repite en un vuelo', () => {
        const porVuelo = new Map<string, number>();
        const documentos = new Set<string>();
        for (const r of reservas.filter(
          (x) => x.estado === 'PAGADA' || x.estado === 'RESERVADA',
        )) {
          // La reserva reubicada ya no cuenta: su derivada ocupa su lugar.
          if (r.reubicadaAVuelo !== undefined) continue;
          for (const t of r.tiquetes) {
            const llave = `${r.numeroVuelo}|${t.tipoDocumento}|${t.documento}`;
            expect(documentos.has(llave)).toBe(false);
            documentos.add(llave);
          }
          const v = `${r.comprador}|${r.numeroVuelo}`;
          porVuelo.set(v, (porVuelo.get(v) ?? 0) + r.tiquetes.length);
        }
        expect(Math.max(...porVuelo.values())).toBeLessThanOrEqual(5);
      });

      it('el vuelo 26 sale en 50 minutos, es nacional y no entra en los destacados', () => {
        expect(vuelo(26)).toMatchObject({
          origen: 'Cali',
          destino: 'Bogotá',
          enMinutos: 50,
          estado: EstadoVuelo.PROGRAMADO,
        });
        expect(EXTRANJERAS).not.toContain(vuelo(26).origen);
        expect(EXTRANJERAS).not.toContain(vuelo(26).destino);
        expect(vuelo(26).promociones).toEqual([]);
        // Sale a menos de 1 h: U2 lo oculta, así que los destacados son 20 a 25.
        expect(vuelo(26).enMinutos).toBeLessThan(60);
      });

      it('Laura: una tarjeta de crédito vigente con RECARGA y una de débito vencida sin movimientos', () => {
        expect(
          LAURA.tarjetas.map((t) => [t.tipo, t.vencimiento, t.recarga]),
        ).toEqual([
          ['CREDITO', 'VIGENTE', true],
          ['DEBITO', 'VENCIDA', false],
        ]);
        // Último día del mes anterior, en la fecha de Colombia.
        expect(vencimientoTarjetaDemo(LAURA.tarjetas[1], ahora)).toBe(
          '2026-10-31',
        );
        // 1 de noviembre 00:30 en Colombia (05:30 UTC): todavía noviembre.
        expect(
          vencimientoTarjetaDemo(
            LAURA.tarjetas[1],
            new Date('2026-11-01T05:30:00Z'),
          ),
        ).toBe('2026-10-31');
        // 02:00 UTC del 1 de noviembre es todavía 31 de octubre en Colombia.
        expect(
          vencimientoTarjetaDemo(
            LAURA.tarjetas[1],
            new Date('2026-11-01T02:00:00Z'),
          ),
        ).toBe('2026-09-30');
        expect(vencimientoTarjetaDemo(LAURA.tarjetas[0], ahora)).toBe(
          '2032-12-31',
        );
      });

      it('Mateo: cumple 15 años hoy en Colombia, con tarjeta de identidad de 10 dígitos y sin tarjetas', () => {
        const mateo = CLIENTES_DEMO.find((c) => c.usuario === 'mateo.demo')!;
        expect(mateo.tipoDocumento).toBe('TARJETA_IDENTIDAD');
        expect(mateo.dni).toMatch(/^[0-9]{10}$/);
        expect(mateo.tarjetas).toEqual([]);
        expect(fechaNacimientoDemo(mateo, ahora)).toBe('2011-11-16');
        // 02:00 UTC del 17 todavía es 16 de noviembre en Colombia.
        expect(
          fechaNacimientoDemo(mateo, new Date('2026-11-17T02:00:00Z')),
        ).toBe('2011-11-16');
        expect(fechaNacimientoDemo(LAURA, ahora)).toBe('1994-03-08');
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

describe('mensajes de demostración (024, CL3)', () => {
  const textos = MENSAJES_DEMO.flatMap((m) => [
    m.contenido,
    ...(m.respuesta ? [m.respuesta.contenido] : []),
  ]);

  it('todos los textos tienen de 1 a 1000 caracteres', () => {
    for (const texto of textos) {
      expect(texto.trim().length).toBeGreaterThanOrEqual(1);
      expect([...texto].length).toBeLessThanOrEqual(1000);
    }
  });

  it('hay exactamente un pendiente (de hace 3 horas) y un respondido de hace 2 días con su respuesta vista', () => {
    const pendientes = MENSAJES_DEMO.filter((m) => !m.respuesta);
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0].haceHoras).toBe(3);
    const respondidos = MENSAJES_DEMO.filter((m) => m.respuesta);
    expect(respondidos).toHaveLength(1);
    expect(respondidos[0].haceHoras).toBe(48);
    const r = respondidos[0].respuesta!;
    expect(r.haceHoras).toBeLessThan(respondidos[0].haceHoras);
    expect(r.vistaHaceHoras).toBeLessThan(r.haceHoras);
  });

  it('admin.demo es un administrador de prueba con correo de @example.test', () => {
    expect(ADMIN_DEMO.usuario).toBe('admin.demo');
    expect(ADMIN_DEMO.correo).toBe('admin.demo' + DOMINIO_DEMO);
  });
});
