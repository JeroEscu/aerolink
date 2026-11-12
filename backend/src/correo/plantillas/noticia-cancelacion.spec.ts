import { plantillaNoticiaCancelacion } from './noticia-cancelacion';

describe('plantillaNoticiaCancelacion (P7)', () => {
  const base = {
    codigoVuelo: 1019,
    origen: 'Medellín',
    destino: 'Bogotá',
    salida: 'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5',
    motivo: 'Tormenta en la ruta',
    urlNoticias: 'http://localhost:4200/noticias',
    urlPerfil: 'http://localhost:4200/perfil',
  };

  it('el asunto nombra el vuelo; el cuerpo trae ruta, salida, motivo y enlaces', () => {
    const { asunto, html } = plantillaNoticiaCancelacion(base);
    expect(asunto).toBe('Vuelo 1019 cancelado por fuerza mayor');
    expect(html).toContain('Medellín → Bogotá');
    expect(html).toContain('06:40 · Medellín, UTC-5');
    expect(html).toContain('Motivo: Tormenta en la ruta');
    expect(html).toContain('href="http://localhost:4200/noticias"');
    expect(html).toContain('href="http://localhost:4200/perfil"');
  });

  it('escapa el motivo en HTML', () => {
    const { html } = plantillaNoticiaCancelacion({
      ...base,
      motivo: '<img src=x onerror=alert(1)>',
    });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
