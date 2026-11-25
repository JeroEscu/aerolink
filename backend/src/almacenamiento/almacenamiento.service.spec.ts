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
    SUPABASE_BUCKET_VUELOS: 'vuelos',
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

  describe('validarImagenSubida', () => {
    it('devuelve el tipo real y no escribe nada', () => {
      expect(
        servicio.validarImagenSubida({ buffer: PNG, size: PNG.length }),
      ).toEqual({ extension: 'png', mime: 'image/png' });
      expect(existsSync(join(carpeta, 'perfiles'))).toBe(false);
    });

    it('rechaza un tipo no permitido sin escribir nada', () => {
      const falso = Buffer.from('GIF89a-no-permitido');
      expect(() =>
        servicio.validarImagenSubida({ buffer: falso, size: falso.length }),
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
        servicio.validarImagenSubida({ buffer: grande, size: grande.length }),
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

describe('AlmacenamientoService: imagen de vuelo (local)', () => {
  const CLAVE = /^vuelos\/[0-9a-f-]{36}\.png$/;
  let carpeta: string;
  let servicio: AlmacenamientoService;

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'aerolink-uploads-'));
    servicio = new AlmacenamientoService(config('local'), null, carpeta);
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  it('B6.1: guarda en uploads/vuelos y devuelve la clave relativa', async () => {
    const { clave } = await servicio.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    expect(clave).toMatch(CLAVE);
    expect(existsSync(join(carpeta, clave))).toBe(true);
  });

  it('B6.2: rechaza un archivo que no es imagen o de más de 2 MB sin escribir nada', async () => {
    const falso = Buffer.from('<?php echo 1; ?>');
    await expect(
      servicio.guardarImagenVuelo({ buffer: falso, size: falso.length }),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_INVALIDO' });
    const grande = Buffer.concat([PNG, Buffer.alloc(TAMANO_MAXIMO_BYTES)]);
    await expect(
      servicio.guardarImagenVuelo({ buffer: grande, size: grande.length }),
    ).rejects.toMatchObject({
      codigo: 'ARCHIVO_INVALIDO',
      message: 'La imagen no puede pesar más de 2 MB.',
    });
    expect(existsSync(join(carpeta, 'vuelos'))).toBe(false);
  });

  it('B6.3: la URL se arma con BACKEND_URL y la clave', async () => {
    const { clave } = await servicio.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    expect(servicio.urlImagenVuelo(clave, 'Medellín')).toBe(
      `http://localhost:3000/archivos/${clave}`,
    );
  });

  it('E4: sin propia usa la imagen de la ciudad destino y, si no tiene, la genérica', () => {
    expect(servicio.urlImagenVuelo(null, 'Medellín')).toBe(
      'http://localhost:3000/predeterminadas/ciudades/medellin.png',
    );
    expect(servicio.urlImagenVuelo(null, 'Nueva York')).toBe(
      'http://localhost:3000/predeterminadas/ciudades/nueva-york.jpg',
    );
    expect(servicio.urlImagenVuelo(null, 'Barranquilla')).toBe(
      'http://localhost:3000/predeterminadas/vuelo1.jpg',
    );
    expect(servicio.urlImagenGenerica()).toBe(
      'http://localhost:3000/predeterminadas/vuelo1.jpg',
    );
  });

  it('E4: con propia usa la propia aunque el destino tenga predeterminada', async () => {
    const { clave } = await servicio.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    expect(servicio.urlImagenVuelo(clave, 'Cali')).toBe(
      `http://localhost:3000/archivos/${clave}`,
    );
  });

  it('E4: subirPredeterminadas falla con STORAGE_MODE=local', async () => {
    await expect(servicio.subirPredeterminadas()).rejects.toThrow(
      'imagenes:subir solo funciona con STORAGE_MODE=supabase.',
    );
  });

  it('una clave con formato inválido no genera URL', () => {
    expect(() => servicio.urlImagenVuelo('vuelos/../x.png', 'Cali')).toThrow();
    expect(() => servicio.urlImagenVuelo('perfiles/a.png', 'Cali')).toThrow();
  });

  it('B6.5: borrar elimina el archivo y repetirlo no falla', async () => {
    const { clave } = await servicio.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    await servicio.borrarImagenVuelo(clave);
    expect(existsSync(join(carpeta, clave))).toBe(false);
    await expect(servicio.borrarImagenVuelo(clave)).resolves.toBeUndefined();
  });

  it('B6.5: una clave con .., barras de más o nombre ajeno no borra nada', async () => {
    const { clave } = await servicio.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    const nombre = clave.slice(7);
    await servicio.borrarImagenVuelo(`vuelos/../vuelos/${nombre}`);
    await servicio.borrarImagenVuelo(`vuelos//${nombre}`);
    await servicio.borrarImagenVuelo('vuelos/secreto.png');
    await servicio.borrarImagenVuelo(`../${clave}`);
    expect(readdirSync(join(carpeta, 'vuelos'))).toHaveLength(1);
  });

  it('B6.6: la imagen de perfil sigue en su carpeta', async () => {
    await servicio.guardarImagenPerfil({ buffer: PNG, size: PNG.length });
    expect(readdirSync(join(carpeta, 'perfiles'))).toHaveLength(1);
    expect(existsSync(join(carpeta, 'vuelos'))).toBe(false);
  });
});

describe('AlmacenamientoService: imagen de vuelo (supabase)', () => {
  function crear(subida: { error: unknown } = { error: null }) {
    const desde = jest.fn();
    const bucket = {
      upload: jest.fn().mockResolvedValue(subida),
      getPublicUrl: jest.fn((nombre: string) => ({
        data: {
          publicUrl: `https://x.supabase.co/storage/v1/object/public/vuelos/${nombre}`,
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
      servicio: new AlmacenamientoService(config('supabase'), cliente),
    };
  }

  it('B6.1: sube al bucket de vuelos sin el prefijo y devuelve la clave', async () => {
    const { servicio, bucket, desde } = crear();
    const { clave } = await servicio.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    expect(desde).toHaveBeenCalledWith('vuelos');
    const [nombre, , opciones] = bucket.upload.mock.calls[0] as [
      string,
      Buffer,
      { contentType: string },
    ];
    expect(nombre).toMatch(NOMBRE);
    expect(opciones.contentType).toBe('image/png');
    expect(clave).toBe(`vuelos/${nombre}`);
  });

  it('B6.2: rechaza antes de llamar a Supabase', async () => {
    const { servicio, bucket } = crear();
    await expect(
      servicio.guardarImagenVuelo({ buffer: Buffer.from('texto'), size: 5 }),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_INVALIDO' });
    expect(bucket.upload).not.toHaveBeenCalled();
  });

  it('un error de Supabase se propaga sin detalles', async () => {
    const { servicio } = crear({ error: { message: 'clave-secreta' } });
    await expect(
      servicio.guardarImagenVuelo({ buffer: PNG, size: PNG.length }),
    ).rejects.toThrow('No se pudo guardar la imagen en el almacenamiento.');
  });

  it('B6.3: la URL sale del bucket de vuelos con el nombre de la clave', () => {
    const { servicio, bucket, desde } = crear();
    const nombre = '123e4567-e89b-12d3-a456-426614174000.webp';
    expect(servicio.urlImagenVuelo(`vuelos/${nombre}`, 'Cali')).toBe(
      `https://x.supabase.co/storage/v1/object/public/vuelos/${nombre}`,
    );
    expect(desde).toHaveBeenCalledWith('vuelos');
    expect(bucket.getPublicUrl).toHaveBeenCalledWith(nombre);
  });

  it('E4: sin propia da la URL del bucket de vuelos para la ciudad o la genérica', () => {
    const { servicio, bucket } = crear();
    expect(servicio.urlImagenVuelo(null, 'Cali')).toBe(
      'https://x.supabase.co/storage/v1/object/public/vuelos/predeterminadas/ciudades/cali.png',
    );
    expect(servicio.urlImagenVuelo(null, 'Barranquilla')).toBe(
      'https://x.supabase.co/storage/v1/object/public/vuelos/predeterminadas/vuelo1.jpg',
    );
    expect(bucket.getPublicUrl).toHaveBeenCalledWith(
      'predeterminadas/vuelo1.jpg',
    );
  });

  it('E4: subirPredeterminadas sube las 21 rutas con upsert y su contentType, y repetir da lo mismo', async () => {
    const { servicio, bucket, desde } = crear();
    const primera = await servicio.subirPredeterminadas();
    const segunda = await servicio.subirPredeterminadas();
    expect(primera).toHaveLength(21);
    expect(primera).toContain('predeterminadas/vuelo1.jpg');
    expect(primera).toContain('predeterminadas/ciudades/cali.png');
    expect(primera).toContain('predeterminadas/ciudades/madrid.jpg');
    expect(segunda).toEqual(primera);
    expect(desde).toHaveBeenCalledWith('vuelos');
    const llamadas = bucket.upload.mock.calls.slice(0, 21) as [
      string,
      Buffer,
      { contentType: string; upsert: boolean },
    ][];
    for (const [ruta, , opciones] of llamadas) {
      expect(opciones.upsert).toBe(true);
      expect(opciones.contentType).toBe(
        ruta.endsWith('.png') ? 'image/png' : 'image/jpeg',
      );
    }
  });

  it('E4: un error de Supabase al subir no filtra detalles', async () => {
    const { servicio } = crear({ error: { message: 'clave-secreta' } });
    await expect(servicio.subirPredeterminadas()).rejects.toThrow(
      /^No se pudo subir la imagen predeterminadas\/[^ ]+\.$/,
    );
  });

  it('B6.5: borrar quita el objeto por su nombre y no borra claves ajenas', async () => {
    const { servicio, bucket } = crear();
    const nombre = '123e4567-e89b-12d3-a456-426614174000.png';
    await servicio.borrarImagenVuelo(`vuelos/${nombre}`);
    expect(bucket.remove).toHaveBeenCalledWith([nombre]);
    bucket.remove.mockClear();
    await servicio.borrarImagenVuelo('vuelos/../x.png');
    await servicio.borrarImagenVuelo(`perfiles/${nombre}`);
    expect(bucket.remove).not.toHaveBeenCalled();
  });
});
