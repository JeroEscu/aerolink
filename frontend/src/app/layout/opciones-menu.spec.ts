import { opcionesDeMenu } from './opciones-menu';

const etiquetas = (rol: Parameters<typeof opcionesDeMenu>[0], pendiente = false) =>
  opcionesDeMenu(rol, pendiente).map((o) => o.etiqueta);

describe('opcionesDeMenu', () => {
  it('visitante: Buscar vuelos y Noticias', () => {
    expect(etiquetas(null)).toEqual(['Buscar vuelos', 'Noticias']);
  });

  it('cliente: Buscar vuelos, Noticias, Billetera y Perfil (solo en móvil); sin Carrito ni Mis viajes', () => {
    const o = opcionesDeMenu('CLIENTE', false);
    expect(o.map((x) => x.etiqueta)).toEqual(['Buscar vuelos', 'Noticias', 'Billetera', 'Perfil']);
    expect(o.find((x) => x.etiqueta === 'Billetera')?.ruta).toBe('/billetera');
    expect(o.filter((x) => x.soloMovil).map((x) => x.ruta)).toEqual(['/perfil']);
  });

  it('administrador: Vuelos, Noticias y Perfil', () => {
    expect(etiquetas('ADMINISTRADOR')).toEqual(['Vuelos', 'Noticias', 'Perfil']);
  });

  it('root: Administradores, Buscar vuelos, Noticias y Mi cuenta; no ve «Vuelos»', () => {
    expect(etiquetas('ROOT')).toEqual([
      'Administradores',
      'Buscar vuelos',
      'Noticias',
      'Mi cuenta',
    ]);
    expect(etiquetas('ROOT')).not.toContain('Vuelos');
  });

  it('administrador pendiente: ninguna opción', () => {
    expect(etiquetas('ADMINISTRADOR', true)).toEqual([]);
  });

  it('en móvil «Buscar vuelos» se llama «Buscar»', () => {
    expect(opcionesDeMenu(null, false)[0].etiquetaMovil).toBe('Buscar');
  });

  it('cada opción trae un icono', () => {
    for (const rol of [null, 'CLIENTE', 'ADMINISTRADOR', 'ROOT'] as const) {
      expect(opcionesDeMenu(rol, false).every((o) => o.icono !== '')).toBe(true);
    }
  });
});
