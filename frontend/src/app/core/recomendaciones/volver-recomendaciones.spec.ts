import { destinoVolverRecomendaciones } from './volver-recomendaciones';

describe('destinoVolverRecomendaciones', () => {
  it.each([
    ['el inicio', '/', '/'],
    ['la búsqueda con parámetros', '/vuelos?origen=c-1&pagina=2', '/vuelos?origen=c-1&pagina=2'],
    [
      'el flujo 2 con ida y página del regreso',
      '/vuelos?ida=5&rPagina=2',
      '/vuelos?ida=5&rPagina=2',
    ],
    ['la búsqueda sin parámetros', '/vuelos', '/vuelos'],
    ['una URL externa', 'https://ejemplo.com/vuelos', '/'],
    ['una URL sin protocolo hacia otro sitio', '//otro.com/vuelos', '/'],
    ['una ruta que no está en la lista', '/billetera', '/'],
    ['una ruta de la lista con camino más largo', '/vuelos/1009', '/'],
    ['sin valor', undefined, '/'],
    ['un número', 5, '/'],
    ['una cadena vacía', '', '/'],
  ])('%s', (_caso, entrada, esperado) => {
    expect(destinoVolverRecomendaciones(entrada)).toBe(esperado);
  });
});
