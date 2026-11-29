import { esRutaAfin, opcionesDeMenu } from './opciones-menu';

const etiquetas = (rol: Parameters<typeof opcionesDeMenu>[0], pendiente = false) =>
  opcionesDeMenu(rol, pendiente).map((o) => o.etiqueta);

describe('opcionesDeMenu', () => {
  it('visitante: Buscar vuelos, Noticias y Check-in, también en la barra inferior (AP4-V1)', () => {
    expect(etiquetas(null)).toEqual(['Buscar vuelos', 'Noticias', 'Check-in']);
    const checkIn = opcionesDeMenu(null, false).find((x) => x.etiqueta === 'Check-in');
    expect(checkIn?.ruta).toBe('/check-in');
    expect(checkIn?.soloBarraSuperior).toBeUndefined();
  });

  it('cliente: Buscar vuelos, Noticias, Check-in, Mis viajes, Billetera, Carrito (de último) y Perfil (solo en móvil) (C10.1, P1)', () => {
    const o = opcionesDeMenu('CLIENTE', false);
    expect(o.map((x) => x.etiqueta)).toEqual([
      'Buscar vuelos',
      'Noticias',
      'Check-in',
      'Mis viajes',
      'Billetera',
      'Carrito',
      'Perfil',
    ]);
    const carrito = o.find((x) => x.etiqueta === 'Carrito');
    expect(carrito?.ruta).toBe('/carrito');
    expect(carrito?.icono).toBe('shopping_cart');
    expect(carrito?.contador).toBe('carrito');
    expect(carrito?.soloBarraSuperior).toBe(true);
    const checkIn = o.find((x) => x.etiqueta === 'Check-in');
    expect(checkIn?.ruta).toBe('/check-in');
    // En móvil va arriba junto al carrito, no en la barra inferior (AP4-V1).
    expect(checkIn?.soloBarraSuperior).toBe(true);
    const viajes = o.find((x) => x.etiqueta === 'Mis viajes');
    expect(viajes?.ruta).toBe('/mis-viajes');
    expect(viajes?.etiquetaMovil).toBe('Viajes');
    expect(o.find((x) => x.etiqueta === 'Billetera')?.ruta).toBe('/billetera');
    expect(o.filter((x) => x.soloMovil).map((x) => x.ruta)).toEqual(['/perfil']);
  });

  it('administrador: Vuelos, Noticias, Mensajes (con contador, después de Noticias) y Perfil', () => {
    expect(etiquetas('ADMINISTRADOR')).toEqual(['Vuelos', 'Noticias', 'Mensajes', 'Perfil']);
    const mensajes = opcionesDeMenu('ADMINISTRADOR', false).find((o) => o.etiqueta === 'Mensajes');
    expect(mensajes?.ruta).toBe('/admin/mensajes');
    expect(mensajes?.contador).toBe('mensajes');
    expect(mensajes?.soloBarraSuperior).toBeUndefined();
  });

  it('«Mensajes» es solo del administrador activo (HU-29)', () => {
    for (const rol of [null, 'CLIENTE', 'ROOT'] as const) {
      expect(etiquetas(rol)).not.toContain('Mensajes');
    }
    expect(etiquetas('ADMINISTRADOR', true)).toEqual([]);
  });

  it('administrador y root no ven «Check-in»', () => {
    expect(etiquetas('ADMINISTRADOR')).not.toContain('Check-in');
    expect(etiquetas('ROOT')).not.toContain('Check-in');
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

describe('esRutaAfin del carrito y del pago (DESIGN.md §7.3)', () => {
  const opciones = opcionesDeMenu('CLIENTE', false);
  const carrito = opciones.find((o) => o.etiqueta === 'Carrito')!;
  const buscar = opciones[0];

  it.each([
    ['/pago?origen=carrito', true, false],
    ['/pago?ida=1056&claseIda=ECONOMICA&pasajeros=2', false, true],
    ['/pago?reservas=a,b', false, false],
    ['/pago', false, false],
  ])('%s: Carrito=%s, Buscar vuelos=%s', (url, esCarrito, esBuscar) => {
    expect(esRutaAfin(carrito, url)).toBe(esCarrito);
    expect(esRutaAfin(buscar, url)).toBe(esBuscar);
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
