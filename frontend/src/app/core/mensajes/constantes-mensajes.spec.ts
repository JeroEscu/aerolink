import {
  errorDeMensaje,
  errorDeRespuesta,
  RESPUESTA_ERROR_LARGA,
  RESPUESTA_ERROR_VACIA,
  longitudMensaje,
  MENSAJE_ERROR_LARGO,
  MENSAJE_ERROR_VACIO,
} from './constantes-mensajes';

describe('reglas de longitud del mensaje', () => {
  it.each([
    ['', MENSAJE_ERROR_VACIO],
    ['   \n ', MENSAJE_ERROR_VACIO],
    ['a', null],
    ['a'.repeat(1000), null],
    ['a'.repeat(1001), MENSAJE_ERROR_LARGO],
    ['😀'.repeat(1000), null],
    ['😀'.repeat(1001), MENSAJE_ERROR_LARGO],
    ['  ' + 'a'.repeat(1000) + '  ', null],
  ])('caso %#', (texto, esperado) => {
    expect(errorDeMensaje(texto)).toBe(esperado);
  });

  it('cuenta puntos de código, no unidades UTF-16', () => {
    expect('😀😀'.length).toBe(4);
    expect(longitudMensaje('😀😀')).toBe(2);
  });

  it('errorDeRespuesta usa los textos de la respuesta del administrador', () => {
    expect(errorDeRespuesta('  ')).toBe(RESPUESTA_ERROR_VACIA);
    expect(errorDeRespuesta('a'.repeat(1001))).toBe(RESPUESTA_ERROR_LARGA);
    expect(errorDeRespuesta('a'.repeat(1000))).toBeNull();
  });
});
