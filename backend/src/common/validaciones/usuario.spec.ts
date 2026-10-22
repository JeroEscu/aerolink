import { esUsuarioReservado, esUsuarioValido } from './usuario';

describe('esUsuarioValido', () => {
  it.each(['anap', 'ana.p', 'a-b_c', 'root', 'ab1c', 'Ana.P', 'a'.repeat(30)])(
    'acepta %s',
    (v) => expect(esUsuarioValido(v)).toBe(true),
  );
  it.each([
    'abc',
    'a'.repeat(31),
    '.ana',
    'ana.',
    '-ana',
    'ana_',
    'ana@x',
    'ana p',
    'ñandú',
    '',
    null,
    12345,
  ])('rechaza %p', (v) => expect(esUsuarioValido(v)).toBe(false));
});

describe('esUsuarioReservado', () => {
  it.each(['root', 'ROOT', 'admin', 'Administrador', 'adm_ab12cd34', 'adm_x'])(
    '%s es reservado',
    (v) => expect(esUsuarioReservado(v)).toBe(true),
  );
  it.each(['ana', 'administrador2', 'adm-x', 'madm_x'])('%s no lo es', (v) =>
    expect(esUsuarioReservado(v)).toBe(false),
  );
});
