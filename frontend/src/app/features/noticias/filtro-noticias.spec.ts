import { filtroDeUrl, tipoDeFiltro, vacioDeFiltro } from './filtro-noticias';

describe('filtro-noticias', () => {
  it.each([
    ['vuelos', 'VUELO'],
    ['promociones', 'PROMOCION'],
    ['avisos', 'CANCELACION'],
  ] as const)('?tipo=%s es %s en la API', (url, api) => {
    expect(tipoDeFiltro(filtroDeUrl(url))).toBe(api);
  });

  it.each([null, '', 'todas', 'VUELO', 'otro', 'toString', '__proto__'])(
    'el valor %s es Todas',
    (valor) => {
      expect(filtroDeUrl(valor)).toBeNull();
      expect(tipoDeFiltro(filtroDeUrl(valor))).toBeNull();
    },
  );

  it('los textos del vacío por tipo', () => {
    expect(vacioDeFiltro('vuelos').titulo).toBe('No hay nuevos vuelos por ahora');
    expect(vacioDeFiltro('vuelos').texto).toContain('un vuelo nuevo');
    expect(vacioDeFiltro('promociones').titulo).toBe('No hay promociones por ahora');
    expect(vacioDeFiltro('promociones').texto).toContain('una promoción vigente');
    expect(vacioDeFiltro('avisos').titulo).toBe('No hay avisos por ahora');
    expect(vacioDeFiltro('avisos').texto).toContain('un aviso');
    expect(vacioDeFiltro('avisos').texto).toContain('revisa todas las noticias');
  });
});
