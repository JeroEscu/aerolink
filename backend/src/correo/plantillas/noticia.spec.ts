import { plantillaNoticia } from './noticia';

describe('plantillaNoticia (B2.4)', () => {
  const base = {
    origen: 'Medellín',
    destino: 'Bogotá',
    salida: 'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5',
    desde: 'Desde $ 205.000',
    urlVuelo: 'http://localhost:4200/vuelos/1018',
    urlPerfil: 'http://localhost:4200/perfil',
  };

  it('trae asunto, ruta, fecha con zona y los dos enlaces', () => {
    const { asunto, html } = plantillaNoticia(base);
    expect(asunto).toBe('Nuevo vuelo: Medellín → Bogotá');
    expect(html).toContain('Medellín → Bogotá');
    expect(html).toContain('06:40 · Medellín, UTC-5');
    expect(html).toContain('href="http://localhost:4200/vuelos/1018"');
    expect(html).toContain('href="http://localhost:4200/perfil"');
  });

  it('escapa los datos en HTML', () => {
    const { html } = plantillaNoticia({
      ...base,
      origen: '<script>alert(1)</script>',
      urlVuelo: 'http://x/?a="b"&c=<d>',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&quot;b&quot;&amp;c=&lt;d&gt;');
  });
});
