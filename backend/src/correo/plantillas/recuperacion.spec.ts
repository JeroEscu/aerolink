import { plantillaRecuperacion } from './recuperacion';

describe('plantillaRecuperacion', () => {
  it('incluye el enlace, en español, con el asunto', () => {
    const { asunto, html } = plantillaRecuperacion(
      'http://localhost:4200/restablecer-contrasena?token=abc_DEF-123',
    );
    expect(asunto).toBe('Restablece tu contraseña de Aerolink');
    expect(html).toContain(
      'href="http://localhost:4200/restablecer-contrasena?token=abc_DEF-123"',
    );
    expect(html).toContain('lang="es"');
    expect(html).toContain('60 minutos');
  });

  it('escapa el enlace (no se puede inyectar HTML)', () => {
    const { html } = plantillaRecuperacion('http://x/?a="><script>1</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
