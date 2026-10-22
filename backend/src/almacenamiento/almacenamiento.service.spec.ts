import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AlmacenamientoService,
  TAMANO_MAXIMO_BYTES,
} from './almacenamiento.service';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
const NOMBRE = /^[0-9a-f-]{36}\.png$/;

function config(modo: string) {
  const valores: Record<string, string> = {
    STORAGE_MODE: modo,
    BACKEND_URL: 'http://localhost:3000/',
    SUPABASE_BUCKET_PERFILES: 'perfiles',
  };
  return { getOrThrow: (k: string) => valores[k] } as unknown as ConfigService;
}

describe('AlmacenamientoService (local)', () => {
  let carpeta: string;
  let servicio: AlmacenamientoService;

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'aerolink-uploads-'));
    servicio = new AlmacenamientoService(config('local'), null, carpeta);
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  it('guarda con nombre del servidor y devuelve la URL pública', async () => {
    const { url } = await servicio.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    const nombre = url.split('/').pop() ?? '';
    expect(url).toBe(`http://localhost:3000/archivos/perfiles/${nombre}`);
    expect(nombre).toMatch(NOMBRE);
    expect(existsSync(join(carpeta, 'perfiles', nombre))).toBe(true);
  });

  it('acepta exactamente 2 MB', async () => {
    const justo = Buffer.concat([
      PNG,
      Buffer.alloc(TAMANO_MAXIMO_BYTES - PNG.length),
    ]);
    await expect(
      servicio.guardarImagenPerfil({ buffer: justo, size: justo.length }),
    ).resolves.toHaveProperty('url');
  });

  it('rechaza un archivo que no es imagen aunque se llame .png', async () => {
    const falso = Buffer.from('<?php echo 1; ?>');
    await expect(
      servicio.guardarImagenPerfil({ buffer: falso, size: falso.length }),
    ).rejects.toMatchObject({
      estadoHttp: 400,
      codigo: 'ARCHIVO_INVALIDO',
      message: 'El archivo debe ser una imagen JPG, PNG o WebP.',
    });
    expect(existsSync(join(carpeta, 'perfiles'))).toBe(false);
  });

  it('rechaza más de 2 MB', async () => {
    const grande = Buffer.concat([PNG, Buffer.alloc(TAMANO_MAXIMO_BYTES)]);
    await expect(
      servicio.guardarImagenPerfil({ buffer: grande, size: grande.length }),
    ).rejects.toMatchObject({
      codigo: 'ARCHIVO_INVALIDO',
      message: 'La imagen no puede pesar más de 2 MB.',
    });
  });

  describe('validarImagenPerfil', () => {
    it('devuelve el tipo real y no escribe nada', () => {
      expect(
        servicio.validarImagenPerfil({ buffer: PNG, size: PNG.length }),
      ).toEqual({ extension: 'png', mime: 'image/png' });
      expect(existsSync(join(carpeta, 'perfiles'))).toBe(false);
    });

    it('rechaza un tipo no permitido sin escribir nada', () => {
      const falso = Buffer.from('GIF89a-no-permitido');
      expect(() =>
        servicio.validarImagenPerfil({ buffer: falso, size: falso.length }),
      ).toThrow(
        expect.objectContaining({
          codigo: 'ARCHIVO_INVALIDO',
          message: 'El archivo debe ser una imagen JPG, PNG o WebP.',
        }) as Error,
      );
      expect(existsSync(join(carpeta, 'perfiles'))).toBe(false);
    });

    it('rechaza más de 2 MB sin escribir nada', () => {
      const grande = Buffer.concat([PNG, Buffer.alloc(TAMANO_MAXIMO_BYTES)]);
      expect(() =>
        servicio.validarImagenPerfil({ buffer: grande, size: grande.length }),
      ).toThrow(
        expect.objectContaining({
          codigo: 'ARCHIVO_INVALIDO',
          message: 'La imagen no puede pesar más de 2 MB.',
        }) as Error,
      );
      expect(existsSync(join(carpeta, 'perfiles'))).toBe(false);
    });
  });

  it('borrar elimina el archivo y repetirlo no falla', async () => {
    const { url } = await servicio.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    await servicio.borrar(url);
    expect(readdirSync(join(carpeta, 'perfiles'))).toHaveLength(0);
    await expect(servicio.borrar(url)).resolves.toBeUndefined();
  });

  it('borrar ignora nombres que no genera el servidor (sin salir de la carpeta)', async () => {
    await servicio.guardarImagenPerfil({ buffer: PNG, size: PNG.length });
    await servicio.borrar('http://x/archivos/perfiles/..%2F..%2Fsecreto.png');
    await servicio.borrar('http://x/archivos/perfiles/../../etc/passwd');
    expect(readdirSync(join(carpeta, 'perfiles'))).toHaveLength(1);
  });
});

describe('AlmacenamientoService (supabase)', () => {
  function crear(subida: { error: unknown } = { error: null }) {
    const desde = jest.fn();
    const bucket = {
      upload: jest.fn().mockResolvedValue(subida),
      getPublicUrl: jest.fn((nombre: string) => ({
        data: {
          publicUrl: `https://x.supabase.co/storage/v1/object/public/perfiles/${nombre}`,
        },
      })),
      remove: jest.fn().mockResolvedValue({ error: null }),
    };
    const cliente = {
      storage: { from: desde.mockReturnValue(bucket) },
    } as unknown as SupabaseClient;
    return {
      bucket,
      desde,
      cliente,
      servicio: new AlmacenamientoService(config('supabase'), cliente),
    };
  }

  it('sube al bucket con el tipo detectado y devuelve la URL pública', async () => {
    const { servicio, bucket, desde } = crear();
    const { url } = await servicio.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    expect(desde).toHaveBeenCalledWith('perfiles');
    const [nombre, cuerpo, opciones] = bucket.upload.mock.calls[0] as [
      string,
      Buffer,
      { contentType: string },
    ];
    expect(nombre).toMatch(NOMBRE);
    expect(cuerpo).toBe(PNG);
    expect(opciones.contentType).toBe('image/png');
    expect(url).toContain(nombre);
  });

  it('rechaza antes de llamar a Supabase', async () => {
    const { servicio, bucket } = crear();
    await expect(
      servicio.guardarImagenPerfil({ buffer: Buffer.from('texto'), size: 5 }),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_INVALIDO' });
    await expect(
      servicio.guardarImagenPerfil({
        buffer: PNG,
        size: TAMANO_MAXIMO_BYTES + 1,
      }),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_INVALIDO' });
    expect(bucket.upload).not.toHaveBeenCalled();
  });

  it('un error de Supabase se propaga como error interno, sin detalles', async () => {
    const { servicio } = crear({ error: { message: 'clave-secreta' } });
    await expect(
      servicio.guardarImagenPerfil({ buffer: PNG, size: PNG.length }),
    ).rejects.toThrow('No se pudo guardar la imagen en el almacenamiento.');
  });

  it('borrar quita el objeto por su nombre', async () => {
    const { servicio, bucket } = crear();
    const { url } = await servicio.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    await servicio.borrar(url);
    expect(bucket.remove).toHaveBeenCalledWith([url.split('/').pop()]);
  });
});
