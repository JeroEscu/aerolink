import { generarHash, verificar } from './contrasenas';

describe('contrasenas', () => {
  it('genera un hash argon2id que verifica', async () => {
    const hash = await generarHash('Clave#Segura1');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash.length).toBeLessThanOrEqual(255);
    expect(await verificar(hash, 'Clave#Segura1')).toBe(true);
  });

  it('rechaza una contraseña distinta', async () => {
    const hash = await generarHash('Clave#Segura1');
    expect(await verificar(hash, 'otra')).toBe(false);
  });

  it('dos hashes de la misma contraseña difieren (sal)', async () => {
    expect(await generarHash('Clave#Segura1')).not.toBe(
      await generarHash('Clave#Segura1'),
    );
  });

  it('un hash ilegible no lanza: devuelve false', async () => {
    expect(await verificar('no-es-un-hash', 'x')).toBe(false);
  });
});
