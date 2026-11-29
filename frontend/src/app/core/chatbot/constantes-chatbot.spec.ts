import {
  CHATBOT_ERROR_LARGO,
  CHATBOT_ERROR_VACIO,
  CHATBOT_MAX_CARACTERES,
  errorDeChatbot,
  longitudChatbot,
  OPCIONES_MENU,
} from './constantes-chatbot';

describe('reglas de longitud del chatbot', () => {
  it('el máximo es 300', () => {
    expect(CHATBOT_MAX_CARACTERES).toBe(300);
  });

  it.each([
    ['', CHATBOT_ERROR_VACIO],
    ['   \n ', CHATBOT_ERROR_VACIO],
    ['a', null],
    ['a'.repeat(300), null],
    ['a'.repeat(301), CHATBOT_ERROR_LARGO],
    ['😀'.repeat(300), null],
    ['😀'.repeat(301), CHATBOT_ERROR_LARGO],
    ['  ' + 'a'.repeat(300) + '  ', null],
  ])('caso %#', (texto, esperado) => {
    expect(errorDeChatbot(texto)).toBe(esperado);
  });

  it('cuenta puntos de código, no unidades UTF-16', () => {
    expect('😀😀'.length).toBe(4);
    expect(longitudChatbot('😀😀')).toBe(2);
  });

  it('el mensaje de exceso cita los 300 caracteres', () => {
    expect(CHATBOT_ERROR_LARGO).toBe('El mensaje no puede pasar de 300 caracteres.');
  });

  it('el menú tiene los 5 botones en el orden del mockup', () => {
    expect(OPCIONES_MENU.map((o) => o.texto)).toEqual([
      'Buscar vuelos',
      'Cómo reservar y comprar',
      'Promociones',
      'Plazos y límites',
      'Pagos',
    ]);
  });
});
