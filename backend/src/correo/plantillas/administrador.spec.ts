import {
  ASUNTO_BIENVENIDA_ADMINISTRADOR,
  ASUNTO_REENVIO_CLAVE,
  plantillaBienvenidaAdministrador,
  plantillaReenvioClave,
} from './administrador';

const URL = 'http://localhost:4200/iniciar-sesion';
const CORREO = 'nuevo.admin@aerolink.com';
const TEMPORAL = 'Ab3#xYz9!qWe4rTy';

describe.each([
  [
    'bienvenida',
    plantillaBienvenidaAdministrador,
    ASUNTO_BIENVENIDA_ADMINISTRADOR,
  ],
  ['reenvío', plantillaReenvioClave, ASUNTO_REENVIO_CLAVE],
])('plantilla de %s', (_nombre, plantilla, asunto) => {
  it('lleva el asunto, el enlace de ingreso, el correo y la temporal', () => {
    const resultado = plantilla(URL, CORREO, TEMPORAL);
    expect(resultado.asunto).toBe(asunto);
    expect(resultado.html).toContain(`href="${URL}"`);
    expect(resultado.html).toContain(CORREO);
    expect(resultado.html).toContain(TEMPORAL);
  });

  it('termina con la indicación exacta de qué hacer al ingresar', () => {
    const { html } = plantilla(URL, CORREO, TEMPORAL);
    expect(html).toContain(
      'Al ingresar por primera vez, completa tus datos, elige tu usuario y tu nueva contraseña.',
    );
    expect(html).not.toContain('definitiva');
  });

  it('no menciona un usuario provisional', () => {
    const { html } = plantilla(URL, CORREO, TEMPORAL);
    expect(html).not.toContain('adm_');
    expect(html.toLowerCase()).not.toContain('usuario provisional');
  });

  it('escapa un correo con < y una temporal con caracteres especiales', () => {
    const { html } = plantilla(URL, 'a<b>@x.co', 'A&b<c>"d');
    expect(html).not.toContain('a<b>');
    expect(html).toContain('a&lt;b&gt;@x.co');
    expect(html).toContain('A&amp;b&lt;c&gt;&quot;d');
  });
});
