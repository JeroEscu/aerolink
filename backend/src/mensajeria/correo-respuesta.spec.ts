import {
  ASUNTO_RESPUESTA_MENSAJE,
  plantillaRespuestaMensaje,
} from './correo-respuesta';

describe('plantillaRespuestaMensaje (MS2)', () => {
  it('lleva el asunto, el enlace a /mensajes y está en español', () => {
    const { asunto, html } = plantillaRespuestaMensaje(
      'http://localhost:4200/mensajes',
    );
    expect(asunto).toBe('Tienes una respuesta de un administrador');
    expect(asunto).toBe(ASUNTO_RESPUESTA_MENSAJE);
    expect(html).toContain('href="http://localhost:4200/mensajes"');
    expect(html).toContain('lang="es"');
  });

  it('no incluye texto de la respuesta (solo recibe el enlace)', () => {
    expect(plantillaRespuestaMensaje.length).toBe(1);
  });

  it('escapa el enlace', () => {
    const { html } = plantillaRespuestaMensaje(
      'http://x/?a="><script>1</script>',
    );
    expect(html).not.toContain('<script>');
  });
});
