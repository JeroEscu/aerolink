import { Clase } from '../../common/enums/clase.enum';
import {
  DatosCorreoRecomendaciones,
  plantillaRecomendaciones,
  VueloCorreoRecomendaciones,
} from './recomendaciones';

const vuelo = (
  cambios: Partial<VueloCorreoRecomendaciones> = {},
): VueloCorreoRecomendaciones => ({
  origen: 'Pereira',
  destino: 'Cartagena',
  salida: 'Sale el 05/12/2026 a las 06:50 · Pereira, UTC-5',
  claseDesde: Clase.ECONOMICA,
  costoDesde: 1000000,
  promocion: null,
  precioDesde: 1000000,
  urlVuelo: 'http://localhost:4200/vuelos/1009',
  ...cambios,
});

const datos = (
  cambios: Partial<DatosCorreoRecomendaciones> = {},
): DatosCorreoRecomendaciones => ({
  nombre: 'Camila',
  vuelos: [vuelo()],
  urlRecomendaciones: 'http://localhost:4200/recomendaciones',
  ...cambios,
});

describe('plantillaRecomendaciones (RC4, RV13)', () => {
  it('trae el asunto, la ruta, la salida con zona, el precio y los dos enlaces', () => {
    const { asunto, html } = plantillaRecomendaciones(datos());
    expect(asunto).toBe('Tenemos vuelos recomendados para ti');
    expect(html).toContain('Pereira → Cartagena');
    expect(html).toContain('06:50 · Pereira, UTC-5');
    expect(html).toContain('Desde · Económica');
    expect(html).toContain('$1.000.000');
    expect(html).toContain('href="http://localhost:4200/vuelos/1009"');
    expect(html).toContain('href="http://localhost:4200/recomendaciones"');
    expect(html).toContain('Ver mis recomendaciones');
    expect(html).not.toContain('<s ');
  });

  it('con promoción tacha el costo y muestra el precio y el porcentaje', () => {
    const { html } = plantillaRecomendaciones(
      datos({
        vuelos: [
          vuelo({
            promocion: 10,
            costoDesde: 1000000,
            precioDesde: 900000,
            claseDesde: Clase.PRIMERA,
          }),
        ],
      }),
    );
    expect(html).toContain('<s style="color:#5b6b7a;">$1.000.000</s>');
    expect(html).toContain('$900.000');
    expect(html).toContain('10 % de descuento');
    expect(html).toContain('Desde · Primera');
  });

  it('lista cada vuelo con su propio enlace', () => {
    const { html } = plantillaRecomendaciones(
      datos({
        vuelos: [
          vuelo({ urlVuelo: 'http://x/vuelos/1' }),
          vuelo({ urlVuelo: 'http://x/vuelos/2' }),
          vuelo({ urlVuelo: 'http://x/vuelos/3' }),
        ],
      }),
    );
    expect(html.match(/Ver vuelo/g)).toHaveLength(3);
    expect(html).toContain('href="http://x/vuelos/2"');
  });

  it('escapa nombre, ciudades y salida', () => {
    const { html } = plantillaRecomendaciones(
      datos({
        nombre: '<script>alert(1)</script>',
        vuelos: [vuelo({ destino: '<img src=x>', salida: '"><b>x</b>' })],
      }),
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x>');
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('&lt;script&gt;');
  });
});
