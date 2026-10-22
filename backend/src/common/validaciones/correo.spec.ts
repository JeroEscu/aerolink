import { esCorreoValido } from './correo';

describe('esCorreoValido', () => {
  it.each(['ana@correo.co', 'a.b+c@sub.dominio.com', 'ANA@Correo.CO'])(
    'acepta %s',
    (v) => expect(esCorreoValido(v)).toBe(true),
  );
  it.each([
    '',
    'ana',
    'ana@',
    '@correo.co',
    'ana@correo',
    'a b@correo.co',
    'a@@b.co',
    'a@b..co',
    null,
  ])('rechaza %p', (v) => expect(esCorreoValido(v)).toBe(false));

  it('acepta 254 caracteres y rechaza 255', () => {
    const c254 = `${'a'.repeat(64)}@${'d'.repeat(63)}.${'d'.repeat(63)}.${'d'.repeat(58)}.co`;
    expect(c254.length).toBe(254);
    expect(esCorreoValido(c254)).toBe(true);
    expect(esCorreoValido('x' + c254)).toBe(false);
  });
});
