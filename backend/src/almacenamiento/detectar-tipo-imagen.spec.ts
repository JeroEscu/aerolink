import { detectarTipoImagen } from './detectar-tipo-imagen';

const relleno = Buffer.alloc(16);

describe('detectarTipoImagen', () => {
  it('reconoce JPEG', () => {
    const b = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), relleno]);
    expect(detectarTipoImagen(b)).toEqual({
      extension: 'jpg',
      mime: 'image/jpeg',
    });
  });

  it('reconoce PNG', () => {
    const b = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      relleno,
    ]);
    expect(detectarTipoImagen(b)).toEqual({
      extension: 'png',
      mime: 'image/png',
    });
  });

  it('reconoce WebP', () => {
    const b = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x10, 0, 0, 0]),
      Buffer.from('WEBP'),
      relleno,
    ]);
    expect(detectarTipoImagen(b)).toEqual({
      extension: 'webp',
      mime: 'image/webp',
    });
  });

  it('rechaza un RIFF que no es WebP (por ejemplo WAV)', () => {
    const b = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x10, 0, 0, 0]),
      Buffer.from('WAVE'),
    ]);
    expect(detectarTipoImagen(b)).toBeNull();
  });

  it.each([
    ['texto', Buffer.from('hola, esto no es una imagen')],
    ['GIF', Buffer.from('GIF89a......')],
    ['PDF', Buffer.from('%PDF-1.7')],
    ['vacío', Buffer.alloc(0)],
    ['muy corto', Buffer.from([0xff])],
  ])('rechaza %s', (_n, b) => {
    expect(detectarTipoImagen(b)).toBeNull();
  });
});
