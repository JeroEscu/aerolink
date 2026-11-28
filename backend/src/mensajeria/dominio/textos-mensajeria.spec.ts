import {
  extractoMensaje,
  largoEnCaracteres,
  mensajeYaRespondido,
  nombreCompleto,
} from './textos-mensajeria';

describe('nombreCompleto (clarificación 9.2)', () => {
  it('une nombres y apellidos', () => {
    expect(nombreCompleto('Carlos', 'Medina Ruiz')).toBe('Carlos Medina Ruiz');
  });

  it('quita espacios sobrantes y partes vacías', () => {
    expect(nombreCompleto(' Ana ', ' ')).toBe('Ana');
    expect(nombreCompleto(null, 'Pérez')).toBe('Pérez');
    expect(nombreCompleto(null, undefined)).toBe('');
  });
});

describe('mensajeYaRespondido (MS3)', () => {
  it('nombra a quien respondió', () => {
    expect(mensajeYaRespondido('Carlos Medina Ruiz')).toBe(
      'Este mensaje ya fue respondido por Carlos Medina Ruiz',
    );
  });
});

describe('largoEnCaracteres', () => {
  it.each([
    ['', 0],
    ['a', 1],
    ['a'.repeat(1000), 1000],
    ['a'.repeat(1001), 1001],
    ['😀'.repeat(1000), 1000],
    ['😀'.repeat(1001), 1001],
  ])('un texto de %#: cuenta %i', (texto, esperado) => {
    expect(largoEnCaracteres(texto)).toBe(esperado);
  });
});

describe('extractoMensaje', () => {
  it('deja el texto corto como está', () => {
    expect(extractoMensaje('Hola')).toBe('Hola');
  });

  it('junta saltos de línea y espacios repetidos', () => {
    expect(extractoMensaje('  Hola\n\nmundo   otra   vez ')).toBe(
      'Hola mundo otra vez',
    );
  });

  it('corta en 120 caracteres', () => {
    expect(extractoMensaje('a'.repeat(300))).toHaveLength(120);
  });

  it('no parte un emoji al cortar', () => {
    expect(extractoMensaje('😀'.repeat(200))).toBe('😀'.repeat(120));
  });

  it('acepta otro máximo', () => {
    expect(extractoMensaje('abcdef', 3)).toBe('abc');
  });
});
