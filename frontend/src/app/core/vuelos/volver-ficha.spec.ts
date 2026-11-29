import { destinoVolver } from './volver-ficha';

describe('destinoVolver', () => {
  const casos: [string, unknown, 'ROOT' | 'ADMINISTRADOR' | 'CLIENTE' | null, string, string][] = [
    ['noticias', '/noticias?pagina=2', null, 'Volver a noticias', '/noticias?pagina=2'],
    [
      'búsqueda con criterios',
      '/vuelos?origen=a&orden=PRECIO_ASC&pagina=2&regreso=1009',
      'CLIENTE',
      'Volver a la búsqueda',
      '/vuelos?origen=a&orden=PRECIO_ASC&pagina=2&regreso=1009',
    ],
    ['inicio', '/', null, 'Volver al inicio', '/'],
    ['recomendaciones', '/recomendaciones', 'CLIENTE', 'Volver a recomendaciones', '/recomendaciones'],
    [
      'lista de administrador con filtros',
      '/admin/vuelos?estado=PROGRAMADO&desde=2026-12-01&pagina=3',
      'ADMINISTRADOR',
      'Volver a la lista de vuelos',
      '/admin/vuelos?estado=PROGRAMADO&desde=2026-12-01&pagina=3',
    ],
    ['URL externa', 'https://ejemplo.com/noticias', null, 'Volver al inicio', '/'],
    ['URL relativa al protocolo', '//ejemplo.com/noticias', 'CLIENTE', 'Volver al inicio', '/'],
    [
      'barra invertida',
      '/' + String.fromCharCode(92) + 'ejemplo.com',
      null,
      'Volver al inicio',
      '/',
    ],
    ['camino fuera de la lista', '/perfil', 'CLIENTE', 'Volver al inicio', '/'],
    ['no es texto', { volverA: 1 }, null, 'Volver al inicio', '/'],
    ['sin estado, visitante', undefined, null, 'Volver al inicio', '/'],
    ['sin estado, cliente', undefined, 'CLIENTE', 'Volver al inicio', '/'],
    [
      'sin estado, administrador',
      undefined,
      'ADMINISTRADOR',
      'Volver a la lista de vuelos',
      '/admin/vuelos',
    ],
    ['sin estado, root', undefined, 'ROOT', 'Volver al inicio', '/'],
    [
      'URL ajena, administrador',
      'https://ejemplo.com',
      'ADMINISTRADOR',
      'Volver a la lista de vuelos',
      '/admin/vuelos',
    ],
  ];

  it.each(casos)('%s', (_nombre, volverA, rol, texto, url) => {
    expect(destinoVolver(volverA, rol)).toEqual({ texto, url });
  });
});
