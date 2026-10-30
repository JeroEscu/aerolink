import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const svg = readFileSync(
  join(__dirname, '..', '..', 'recursos', 'vuelo-por-defecto.svg'),
  'utf8',
);

// Paleta de docs/DESIGN.md usada por la ilustración (marino, cian, cian suave, blanco).
const PERMITIDOS = ['#122952', '#0ab5d1', '#e6f7fb', '#ffffff'];

describe('Ilustración de vuelo por defecto (B9.1)', () => {
  it('usa solo colores de DESIGN.md', () => {
    const colores = (svg.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).map((c) =>
      c.toLowerCase(),
    );
    expect(colores.length).toBeGreaterThan(0);
    for (const color of colores) {
      expect(PERMITIDOS).toContain(color);
    }
  });

  it('dibuja la ruta con trazo punteado y dos puntos', () => {
    expect(svg).toMatch(/stroke-dasharray="[^"]+"/);
    expect(svg).toMatch(/stroke="#0AB5D1"/);
    expect(svg.match(/<circle /g)).toHaveLength(2);
  });

  it('declara su descripción accesible', () => {
    expect(svg).toContain('aria-label="Ilustración de una ruta de vuelo"');
  });
});
