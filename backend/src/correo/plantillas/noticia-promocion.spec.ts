import { plantillaNoticiaPromocion } from './noticia-promocion';

describe('plantillaNoticiaPromocion (P7)', () => {
  const base = {
    origen: 'Bogotá',
    destino: 'Miami',
    porcentaje: 10,
    salida: 'Sale el 05/11/2026 a las 06:50 · Bogotá, UTC-5',
    urlVuelo: 'http://localhost:4200/vuelos/1009',
    urlPerfil: 'http://localhost:4200/perfil',
  };

  it('el asunto nombra el porcentaje y la ruta; el cuerpo trae la salida y los dos enlaces', () => {
    const { asunto, html } = plantillaNoticiaPromocion(base);
    expect(asunto).toBe('Promoción del 10 %: Bogotá → Miami');
    expect(html).toContain('10 % de descuento en las dos clases');
    expect(html).toContain('06:50 · Bogotá, UTC-5');
    expect(html).toContain('href="http://localhost:4200/vuelos/1009"');
    expect(html).toContain('href="http://localhost:4200/perfil"');
  });

  it('escapa los datos en HTML', () => {
    const { html } = plantillaNoticiaPromocion({
      ...base,
      destino: '<script>alert(1)</script>',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
