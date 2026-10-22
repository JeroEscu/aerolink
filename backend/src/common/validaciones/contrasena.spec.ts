import { esContrasenaValida } from './contrasena';

describe('esContrasenaValida', () => {
  it.each(['Abcdef1!', 'Clave segura 1', 'ÑandúAbc1.', 'Aa1' + '!'.repeat(61)])(
    'acepta %p',
    (v) => expect(esContrasenaValida(v)).toBe(true),
  );

  it('cuenta la Ñ como mayúscula', () => {
    expect(esContrasenaValida('ñandu1.Ñ')).toBe(true);
    expect(esContrasenaValida('ñandu1.a')).toBe(false);
  });

  it('cuenta el espacio como carácter especial', () => {
    expect(esContrasenaValida('Abcdef 1')).toBe(true);
  });

  it('mide la longitud en puntos de código (64 sí, 65 no)', () => {
    const emoji = '😀'; // 1 punto de código, 2 unidades UTF-16
    expect(esContrasenaValida('Aa1' + emoji.repeat(61))).toBe(true);
    expect(esContrasenaValida('Aa1' + emoji.repeat(62))).toBe(false);
  });

  it.each([
    ['corta', 'Abc1!'],
    ['sin mayúscula', 'abcdef1!'],
    ['sin minúscula', 'ABCDEF1!'],
    ['sin número', 'Abcdefg!'],
    ['sin especial', 'Abcdefg1'],
    ['con carácter de control', 'Abcdef1!\n'],
    ['con tabulación', 'Abc\tdef1!'],
    ['de 65 caracteres', 'Aa1' + '!'.repeat(62)],
  ])('rechaza la contraseña %s', (_nombre, v) =>
    expect(esContrasenaValida(v)).toBe(false),
  );

  it('rechaza lo que no es texto', () => {
    expect(esContrasenaValida(undefined)).toBe(false);
    expect(esContrasenaValida(12345678)).toBe(false);
  });
});
