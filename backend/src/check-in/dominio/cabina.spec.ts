import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { CAPACIDAD, CUPOS_POR_CLASE } from '../../vuelos/constantes-vuelos';
import {
  ElementoCabina,
  etiquetaSilla,
  filasCabina,
  numeroDeEtiqueta,
} from './cabina';
import { CASOS_CABINA, ETIQUETAS_INEXISTENTES } from './cabina.casos';

const tipoDe = (t: string) => t as TipoVuelo;

/** `A`, `-` (hueco) o `|` (pasillo) de cada elemento, para comparar una fila de un vistazo. */
const dibujo = (elementos: ElementoCabina[]): string =>
  elementos
    .map((e) =>
      e.tipo === 'SILLA'
        ? e.etiqueta.replace(/^\d+/, '')
        : e.tipo === 'HUECO'
          ? '-'
          : '|',
    )
    .join('');

describe('cabina: tabla de casos (SL5)', () => {
  it.each(
    CASOS_CABINA.map(
      (c) => [`${c.tipo} ${c.numero} = ${c.etiqueta}`, c] as const,
    ),
  )('%s', (_n, caso) => {
    const tipo = tipoDe(caso.tipo);
    expect(etiquetaSilla(tipo, caso.numero)).toBe(caso.etiqueta);
    expect(numeroDeEtiqueta(tipo, caso.etiqueta)).toBe(caso.numero);
    const fila = filasCabina(tipo).find((f) =>
      f.elementos.some((e) => e.tipo === 'SILLA' && e.numero === caso.numero),
    );
    expect(fila?.clase).toBe(caso.clase);
  });

  it.each(
    ETIQUETAS_INEXISTENTES.map(
      (c) => [`${c.tipo} «${c.etiqueta}»`, c] as const,
    ),
  )('la etiqueta %s no existe', (_n, caso) => {
    expect(numeroDeEtiqueta(tipoDe(caso.tipo), caso.etiqueta)).toBeNull();
  });
});

describe('cabina: etiquetas', () => {
  it('numeroDeEtiqueta ignora mayúsculas y espacios sobrantes', () => {
    expect(numeroDeEtiqueta(TipoVuelo.NACIONAL, ' 28f ')).toBe(150);
    expect(numeroDeEtiqueta(TipoVuelo.INTERNACIONAL, '36g')).toBe(250);
  });

  it('numeroDeEtiqueta rechaza lo que no es texto', () => {
    expect(
      numeroDeEtiqueta(TipoVuelo.NACIONAL, undefined as unknown as string),
    ).toBeNull();
  });

  it('etiquetaSilla lanza con un número fuera del vuelo', () => {
    expect(() => etiquetaSilla(TipoVuelo.NACIONAL, 0)).toThrow(RangeError);
    expect(() => etiquetaSilla(TipoVuelo.NACIONAL, 151)).toThrow(RangeError);
    expect(() => etiquetaSilla(TipoVuelo.INTERNACIONAL, 251)).toThrow(
      RangeError,
    );
    expect(() => etiquetaSilla(TipoVuelo.NACIONAL, 1.5)).toThrow(RangeError);
  });

  it.each([TipoVuelo.NACIONAL, TipoVuelo.INTERNACIONAL])(
    '%s: la tabla y su inversa son biyectivas sobre todas las sillas',
    (tipo) => {
      const etiquetas = new Set<string>();
      for (let n = 1; n <= CAPACIDAD[tipo]; n++) {
        const etiqueta = etiquetaSilla(tipo, n);
        etiquetas.add(etiqueta);
        expect(numeroDeEtiqueta(tipo, etiqueta)).toBe(n);
      }
      expect(etiquetas.size).toBe(CAPACIDAD[tipo]);
    },
  );
});

describe('cabina: filas, huecos y pasillos', () => {
  it.each([TipoVuelo.NACIONAL, TipoVuelo.INTERNACIONAL])(
    '%s: 150 o 250 sillas, con los cupos de cada clase y números consecutivos de adelante hacia atrás',
    (tipo) => {
      const sillas = filasCabina(tipo).flatMap((f) =>
        f.elementos.flatMap((e) =>
          e.tipo === 'SILLA' ? [{ ...e, clase: f.clase }] : [],
        ),
      );
      expect(sillas).toHaveLength(CAPACIDAD[tipo]);
      expect(sillas.map((s) => s.numero)).toEqual(
        Array.from({ length: CAPACIDAD[tipo] }, (_, i) => i + 1),
      );
      for (const clase of [Clase.PRIMERA, Clase.ECONOMICA]) {
        expect(sillas.filter((s) => s.clase === clase)).toHaveLength(
          CUPOS_POR_CLASE[tipo][clase],
        );
      }
    },
  );

  it('nacional: 28 filas con la disposición de SL5, un pasillo', () => {
    const filas = filasCabina(TipoVuelo.NACIONAL);
    expect(filas.map((f) => f.fila)).toEqual(
      Array.from({ length: 28 }, (_, i) => i + 1),
    );
    const dib = (n: number) => dibujo(filas[n - 1].elementos);
    expect(dib(1)).toBe('A--|---');
    expect(dib(2)).toBe('A-C|D-F');
    expect(dib(7)).toBe('A-C|D-F');
    expect(dib(8)).toBe('ABC|DEF');
    expect(dib(27)).toBe('ABC|DEF');
    expect(dib(28)).toBe('ABC|D-F');
  });

  it('nacional: la primera clase ocupa las filas 1 a 7 y la económica 8 a 28', () => {
    const filas = filasCabina(TipoVuelo.NACIONAL);
    expect(
      filas.filter((f) => f.clase === Clase.PRIMERA).map((f) => f.fila),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(filas.filter((f) => f.clase === Clase.ECONOMICA)[0].fila).toBe(8);
  });

  it('internacional: 36 filas con la disposición de SL5, dos pasillos', () => {
    const filas = filasCabina(TipoVuelo.INTERNACIONAL);
    expect(filas.map((f) => f.fila)).toEqual(
      Array.from({ length: 36 }, (_, i) => i + 1),
    );
    const dib = (n: number) => dibujo(filas[n - 1].elementos);
    for (let n = 1; n <= 12; n++) {
      expect(dib(n)).toBe('A|DG|K');
    }
    expect(dib(13)).toBe('A|--|K');
    for (let n = 14; n <= 35; n++) {
      expect(dib(n)).toBe('ABC|DEG|HJK');
    }
    expect(dib(36)).toBe('---|D-G|---');
  });

  it('internacional: la primera clase ocupa las filas 1 a 13 y la económica 14 a 36', () => {
    const filas = filasCabina(TipoVuelo.INTERNACIONAL);
    expect(
      Math.max(
        ...filas.filter((f) => f.clase === Clase.PRIMERA).map((f) => f.fila),
      ),
    ).toBe(13);
    expect(
      Math.min(
        ...filas.filter((f) => f.clase === Clase.ECONOMICA).map((f) => f.fila),
      ),
    ).toBe(14);
  });

  it('las sillas del mapa llevan su etiqueta y su número', () => {
    const fila13 = filasCabina(TipoVuelo.INTERNACIONAL)[12];
    expect(fila13.elementos).toEqual([
      { tipo: 'SILLA', etiqueta: '13A', numero: 49 },
      { tipo: 'PASILLO' },
      { tipo: 'HUECO' },
      { tipo: 'HUECO' },
      { tipo: 'PASILLO' },
      { tipo: 'SILLA', etiqueta: '13K', numero: 50 },
    ]);
  });
});
