import { TipoNoticia } from '../common/enums/tipo-noticia.enum';
import { HoraVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  contenidoNoticiaCancelacion,
  contenidoNoticiaPromocion,
  contenidoNoticiaVuelo,
  formatearPesos,
  motivoDeContenidoCancelacion,
  textoSalida,
  tituloNoticiaCancelacion,
  tituloNoticiaPromocion,
  tituloNoticiaVuelo,
  tituloVisibleNoticia,
} from './plantillas-noticia';

const SALIDA: HoraVuelo = {
  instante: '2026-11-18T11:40:00.000Z',
  fecha: '18/11/2026',
  hora: '06:40',
  ciudad: 'Medellín',
  zona: 'UTC-5',
};

describe('plantillas de noticia (B2.1)', () => {
  it('el título es la ruta', () => {
    expect(tituloNoticiaVuelo('Medellín', 'Bogotá')).toBe('Medellín → Bogotá');
  });

  it('el contenido lleva la salida con zona y el costo económico', () => {
    expect(contenidoNoticiaVuelo(SALIDA, '205000.00')).toBe(
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $205.000',
    );
  });

  it('formatea pesos con separador de miles', () => {
    expect(formatearPesos(99999999)).toBe('$99.999.999');
    expect(formatearPesos('1000')).toBe('$1.000');
    expect(formatearPesos(5)).toBe('$5');
  });

  it('textoSalida', () => {
    expect(textoSalida(SALIDA)).toBe(
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5',
    );
  });
});

describe('plantillas de noticia de promoción (P5)', () => {
  it('el título es la ruta', () => {
    expect(tituloNoticiaPromocion('Bogotá', 'Miami')).toBe('Bogotá → Miami');
  });

  it('el contenido lleva el porcentaje, el vuelo y la salida con zona, sin precio', () => {
    const contenido = contenidoNoticiaPromocion(10, 1009, {
      ...SALIDA,
      fecha: '05/11/2026',
      hora: '06:50',
      ciudad: 'Bogotá',
    });
    expect(contenido).toBe(
      '10 % de descuento en las dos clases\nVuelo 1009 · Sale el 05/11/2026 a las 06:50 · Bogotá, UTC-5',
    );
    expect(contenido).not.toContain('$');
  });
});

describe('plantillas de la noticia de cancelación (P5)', () => {
  it('el título nombra el vuelo', () => {
    expect(tituloNoticiaCancelacion(1019)).toBe(
      'Vuelo 1019 cancelado por fuerza mayor',
    );
  });

  it('el contenido lleva ruta, salida con zona y motivo', () => {
    expect(
      contenidoNoticiaCancelacion(
        'Medellín',
        'Bogotá',
        SALIDA,
        'Cierre del aeropuerto por tormenta',
      ),
    ).toBe(
      'Medellín → Bogotá\nSale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nMotivo: Cierre del aeropuerto por tormenta',
    );
  });

  it('con el motivo más largo (300) cabe en la columna de 1000', () => {
    const texto = contenidoNoticiaCancelacion(
      'Barranquilla',
      'San Andrés',
      SALIDA,
      'x'.repeat(300),
    );
    expect(texto.length).toBeLessThanOrEqual(1000);
  });
});

describe('motivoDeContenidoCancelacion (019, plan §3.1)', () => {
  const ida = (motivo: string) =>
    motivoDeContenidoCancelacion(
      contenidoNoticiaCancelacion('Cali', 'Cartagena', SALIDA, motivo),
    );

  it.each([
    ['simple', 'Cierre del aeropuerto por tormenta'],
    ['con saltos de línea', 'Línea uno\nLínea dos\n\nLínea cuatro'],
    ['con «Motivo:» dentro', 'Motivo: otro motivo\nMotivo: y otro'],
    ['con «→» y fechas', 'Cali → Bogotá\nSale el 01/01/2027 a las 10:00'],
    ['de 300 caracteres', 'x'.repeat(300)],
  ])('ida y vuelta: %s', (_d, motivo) => {
    expect(ida(motivo)).toBe(motivo);
  });

  it('un contenido sin motivo da null', () => {
    expect(
      motivoDeContenidoCancelacion('Cali → Cartagena\nSale el 18/11/2026'),
    ).toBeNull();
    expect(motivoDeContenidoCancelacion('')).toBeNull();
  });

  it('un motivo vacío da null', () => {
    expect(
      motivoDeContenidoCancelacion('Cali → Cartagena\nSale\nMotivo: '),
    ).toBeNull();
  });
});

describe('tituloVisibleNoticia (023, D1)', () => {
  it.each([
    [TipoNoticia.VUELO, 'Nuevo vuelo Pereira → Cartagena'],
    [TipoNoticia.PROMOCION, 'Promoción Pereira → Cartagena'],
    [TipoNoticia.CANCELACION, 'Vuelo 1040 cancelado por fuerza mayor'],
  ])('%s', (tipo, esperado) => {
    expect(tituloVisibleNoticia(tipo, 'Pereira', 'Cartagena', 1040)).toBe(
      esperado,
    );
  });
});
