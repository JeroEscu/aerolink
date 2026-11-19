import { esRutaAfin, opcionesDeMenu } from './opciones-menu';

const etiquetas = (rol: Parameters<typeof opcionesDeMenu>[0], pendiente = false) =>
  opcionesDeMenu(rol, pendiente).map((o) => o.etiqueta);

describe('opcionesDeMenu', () => {
  it('visitante: Buscar vuelos y Noticias', () => {
    expect(etiquetas(null)).toEqual(['Buscar vuelos', 'Noticias']);
  });

  it('cliente: Buscar vuelos, Noticias, Mis viajes, Billetera y Perfil (solo en móvil); sin Carrito', () => {
    const o = opcionesDeMenu('CLIENTE', false);
    expect(o.map((x) => x.etiqueta)).toEqual([
      'Buscar vuelos',
      'Noticias',
      'Mis viajes',
      'Billetera',
      'Perfil',
    ]);
    const viajes = o.find((x) => x.etiqueta === 'Mis viajes');
    expect(viajes?.ruta).toBe('/mis-viajes');
    expect(viajes?.etiquetaMovil).toBe('Viajes');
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

describe('esRutaAfin (el recorrido de reserva mantiene «Buscar vuelos»)', () => {
  const buscar = opcionesDeMenu('CLIENTE', false)[0];

  it.each([
    ['/reservar/viajeros?ida=1', true],
    ['/reservar/confirmar', true],
    ['/reservar/confirmada?ids=a', true],
    ['/reservar', true],
    ['/vuelos', false],
    ['/reservarx', false],
    ['/mis-viajes', false],
  ])('%s', (url, esperado) => {
    expect(esRutaAfin(buscar, url)).toBe(esperado);
  });

  it('las demás opciones no tienen rutas afines', () => {
    const otras = opcionesDeMenu('CLIENTE', false).filter((o) => o !== buscar);
    expect(otras.every((o) => !esRutaAfin(o, '/reservar/viajeros'))).toBe(true);
  });
});
