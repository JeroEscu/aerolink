import { plantillaBase } from './base';
import { escaparHtml } from './escapar-html';

describe('escaparHtml', () => {
  it('escapa los cinco caracteres peligrosos', () => {
    expect(escaparHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    );
  });

  it('deja intacto el texto normal con tildes', () => {
    expect(escaparHtml('Contraseña nueva')).toBe('Contraseña nueva');
  });
});

describe('plantillaBase', () => {
  it('genera HTML en español con el diseño base', () => {
    const html = plantillaBase({
      titulo: 'Restablece tu contraseña',
      parrafos: ['Haz clic en el botón.'],
      enlace: { texto: 'Restablecer', url: 'https://app.test/r?token=abc' },
    });
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Restablece tu contraseña');
    expect(html).toContain('Haz clic en el botón.');
    expect(html).toContain('href="https://app.test/r?token=abc"');
    expect(html).toContain('Aerolink');
  });

  it('escapa los datos insertados', () => {
    const html = plantillaBase({
      titulo: '<script>alert(1)</script>',
      parrafos: ['Hola <b>"Ana"</b>'],
      enlace: { texto: 'Ir', url: 'https://x.test/"onclick="mal' },
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('"onclick="mal');
  });
});
