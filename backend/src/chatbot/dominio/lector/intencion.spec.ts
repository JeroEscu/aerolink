import { hayIntencion, hayPalabraDeBusqueda } from './intencion';
import { tokenizar } from './tokens';

const SIN_RUTA = { conMarcador: false };

describe('hayPalabraDeBusqueda', () => {
  it.each([
    'vuelos a madrid',
    'tiquetes baratos',
    'quiero viajar',
    'busco',
    'muestrame lo que hay',
    'boletos disponibles',
    'itinerario',
    'necesito pasajes',
  ])('%j tiene palabra de objeto o de acción', (texto) => {
    expect(hayPalabraDeBusqueda(tokenizar(texto))).toBe(true);
  });

  it.each(['hola', 'pereira a madrid', 'cuanto cuesta', 'plazos', ''])(
    '%j no la tiene',
    (texto) => {
      expect(hayPalabraDeBusqueda(tokenizar(texto))).toBe(false);
    },
  );

  it('no confunde con palabras parecidas', () => {
    expect(hayPalabraDeBusqueda(tokenizar('vueltas verano'))).toBe(false);
  });
});

describe('hayIntencion', () => {
  it('con una palabra de búsqueda', () => {
    expect(hayIntencion(tokenizar('quiero'), SIN_RUTA, false)).toBe(true);
  });

  it('con una ruta con marcador, sin verbo', () => {
    expect(
      hayIntencion(tokenizar('a madrid'), { conMarcador: true }, false),
    ).toBe(true);
  });

  it('con un código con su palabra clave', () => {
    expect(hayIntencion(tokenizar('#1239'), SIN_RUTA, true)).toBe(true);
  });

  it('sin nada de eso no hay intención', () => {
    expect(hayIntencion(tokenizar('madrid'), SIN_RUTA, false)).toBe(false);
  });
});
