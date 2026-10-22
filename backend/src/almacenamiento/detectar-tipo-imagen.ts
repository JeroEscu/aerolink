export interface TipoImagen {
  extension: 'jpg' | 'png' | 'webp';
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function empiezaCon(buffer: Buffer, firma: number[], desde = 0): boolean {
  return (
    buffer.length >= desde + firma.length &&
    firma.every((byte, i) => buffer[desde + i] === byte)
  );
}

/**
 * Detecta el tipo real por los bytes iniciales; el nombre y el tipo
 * declarado por el cliente no cuentan. Devuelve null si no es JPG, PNG o WebP.
 */
export function detectarTipoImagen(buffer: Buffer): TipoImagen | null {
  if (empiezaCon(buffer, [0xff, 0xd8, 0xff])) {
    return { extension: 'jpg', mime: 'image/jpeg' };
  }
  if (empiezaCon(buffer, PNG)) {
    return { extension: 'png', mime: 'image/png' };
  }
  // WebP: "RIFF" + tamaño (4 bytes) + "WEBP"
  if (
    empiezaCon(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    empiezaCon(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { extension: 'webp', mime: 'image/webp' };
  }
  return null;
}
