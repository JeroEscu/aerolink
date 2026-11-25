import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { detectarTipoImagen } from './detectar-tipo-imagen';
import {
  CARPETA_CIUDADES,
  CARPETA_IMAGENES_SEMILLA,
  IMAGEN_GENERICA,
  PREFIJO_CIUDADES,
  mapaImagenesCiudad,
  normalizarNombreCiudad,
  rutaImagenGenerica,
} from './imagenes-predeterminadas';

export const CLIENTE_SUPABASE = 'CLIENTE_SUPABASE';
export const CARPETA_UPLOADS_TOKEN = 'CARPETA_UPLOADS';
export const CARPETA_CIUDADES_TOKEN = 'CARPETA_CIUDADES';

/** `backend/uploads`, igual desde `src/` (pruebas) y desde `dist/` (producción). */
export const CARPETA_UPLOADS = join(__dirname, '..', '..', 'uploads');

export const TAMANO_MAXIMO_BYTES = 2 * 1024 * 1024;

const NOMBRE_VALIDO = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
/** Clave relativa de la imagen de un vuelo, `vuelos/<uuid>.<ext>` (la misma regla del CHECK de la base). */
const CLAVE_VUELO = /^vuelos\/([0-9a-f-]{36}\.(jpg|png|webp))$/;

/** Guarda imágenes de perfil en disco (`local`) o en Supabase Storage (`supabase`). */
@Injectable()
export class AlmacenamientoService {
  private readonly carpetaPerfiles: string;
  private readonly carpetaVuelos: string;
  private readonly carpetaCiudades: string;
  private readonly imagenesCiudad: Map<string, string>;

  constructor(
    private readonly config: ConfigService,
    @Optional()
    @Inject(CLIENTE_SUPABASE)
    private readonly supabase?: SupabaseClient | null,
    @Optional()
    @Inject(CARPETA_UPLOADS_TOKEN)
    carpetaUploads?: string,
    @Optional()
    @Inject(CARPETA_CIUDADES_TOKEN)
    carpetaCiudades?: string,
  ) {
    const raiz = carpetaUploads ?? CARPETA_UPLOADS;
    this.carpetaPerfiles = join(raiz, 'perfiles');
    this.carpetaVuelos = join(raiz, 'vuelos');
    this.carpetaCiudades = carpetaCiudades ?? CARPETA_CIUDADES;
    this.imagenesCiudad = mapaImagenesCiudad(this.carpetaCiudades);
  }

  /**
   * Valida el tipo real y el tamaño sin escribir nada. Lanza ARCHIVO_INVALIDO.
   * Sirve a la foto de perfil y a la imagen del vuelo; el registro la llama antes de crear la cuenta (CU-01, excepción 6).
   */
  validarImagenSubida(archivo: { buffer: Buffer; size: number }): {
    mime: string;
    extension: string;
  } {
    if (
      archivo.size > TAMANO_MAXIMO_BYTES ||
      archivo.buffer.length > TAMANO_MAXIMO_BYTES
    ) {
      throw this.archivoInvalido('La imagen no puede pesar más de 2 MB.');
    }
    const tipo = detectarTipoImagen(archivo.buffer);
    if (!tipo) {
      throw this.archivoInvalido(
        'El archivo debe ser una imagen JPG, PNG o WebP.',
      );
    }
    return tipo;
  }

  /** Valida, guarda con un nombre del servidor y devuelve la URL pública. */
  async guardarImagenPerfil(archivo: {
    buffer: Buffer;
    size: number;
  }): Promise<{ url: string }> {
    const tipo = this.validarImagenSubida(archivo);
    const nombre = `${randomUUID()}.${tipo.extension}`;

    if (this.modo() === 'supabase') {
      const bucket = this.almacen();
      const { error } = await bucket.upload(nombre, archivo.buffer, {
        contentType: tipo.mime,
        upsert: false,
      });
      if (error) {
        throw new Error('No se pudo guardar la imagen en el almacenamiento.');
      }
      return { url: bucket.getPublicUrl(nombre).data.publicUrl };
    }

    await mkdir(this.carpetaPerfiles, { recursive: true });
    await writeFile(join(this.carpetaPerfiles, nombre), archivo.buffer);
    const base = this.config
      .getOrThrow<string>('BACKEND_URL')
      .replace(/\/+$/, '');
    return { url: `${base}/archivos/perfiles/${nombre}` };
  }

  /** Borra la imagen a partir de su URL pública. Si ya no existe, no hace nada. */
  async borrar(url: string): Promise<void> {
    const nombre = url.split('?')[0].split('/').pop() ?? '';
    // Solo nombres generados por el servidor: evita rutas como ../../x.
    if (!NOMBRE_VALIDO.test(nombre)) {
      return;
    }
    if (this.modo() === 'supabase') {
      await this.almacen().remove([nombre]);
      return;
    }
    try {
      await unlink(join(this.carpetaPerfiles, nombre));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * Valida y guarda la imagen de un vuelo con un nombre del servidor. Devuelve la
   * clave relativa `vuelos/<uuid>.<ext>` (no la URL), que es lo que guarda la base.
   */
  async guardarImagenVuelo(archivo: {
    buffer: Buffer;
    size: number;
  }): Promise<{ clave: string }> {
    const tipo = this.validarImagenSubida(archivo);
    const nombre = `${randomUUID()}.${tipo.extension}`;

    if (this.modo() === 'supabase') {
      const { error } = await this.almacenVuelos().upload(
        nombre,
        archivo.buffer,
        { contentType: tipo.mime, upsert: false },
      );
      if (error) {
        throw new Error('No se pudo guardar la imagen en el almacenamiento.');
      }
    } else {
      await mkdir(this.carpetaVuelos, { recursive: true });
      await writeFile(join(this.carpetaVuelos, nombre), archivo.buffer);
    }
    return { clave: `vuelos/${nombre}` };
  }

  /**
   * URL pública de la imagen mostrada de un vuelo: la propia (`clave`), si no la de
   * su ciudad de destino y, si la ciudad no tiene, la genérica. Único punto de resolución.
   */
  urlImagenVuelo(clave: string | null, ciudadDestino: string): string {
    if (clave === null) {
      return this.urlImagenCiudad(ciudadDestino);
    }
    const nombre = CLAVE_VUELO.exec(clave)?.[1];
    if (!nombre) {
      throw new Error('La clave de la imagen del vuelo no es válida.');
    }
    if (this.modo() === 'supabase') {
      return this.almacenVuelos().getPublicUrl(nombre).data.publicUrl;
    }
    return `${this.urlBase()}/archivos/vuelos/${nombre}`;
  }

  /** Imagen predeterminada de una ciudad, o la genérica si no tiene. */
  urlImagenCiudad(nombre: string): string {
    const archivo = this.imagenesCiudad.get(normalizarNombreCiudad(nombre));
    return archivo
      ? this.urlPredeterminada(`${PREFIJO_CIUDADES}/${archivo}`)
      : this.urlImagenGenerica();
  }

  /** Imagen genérica (`vuelo1.jpg`). */
  urlImagenGenerica(): string {
    return this.urlPredeterminada(rutaImagenGenerica());
  }

  /**
   * Sube al bucket de vuelos las predeterminadas (las de ciudad y la genérica) con
   * `upsert`, así que repetirlo no duplica nada. Solo con STORAGE_MODE=supabase.
   * Devuelve las rutas subidas.
   */
  async subirPredeterminadas(): Promise<string[]> {
    if (this.modo() !== 'supabase') {
      throw new Error(
        'imagenes:subir solo funciona con STORAGE_MODE=supabase.',
      );
    }
    const bucket = this.almacenVuelos();
    const origenes: { ruta: string; archivo: string }[] = [
      ...[...this.imagenesCiudad.values()].map((archivo) => ({
        ruta: `${PREFIJO_CIUDADES}/${archivo}`,
        archivo: join(this.carpetaCiudades, archivo),
      })),
      {
        ruta: rutaImagenGenerica(),
        archivo: join(CARPETA_IMAGENES_SEMILLA, IMAGEN_GENERICA),
      },
    ];
    const subidas: string[] = [];
    for (const { ruta, archivo } of origenes) {
      const buffer = await readFile(archivo);
      const tipo = this.validarImagenSubida({ buffer, size: buffer.length });
      const { error } = await bucket.upload(ruta, buffer, {
        contentType: tipo.mime,
        upsert: true,
      });
      if (error) {
        throw new Error(`No se pudo subir la imagen ${ruta}.`);
      }
      subidas.push(ruta);
    }
    return subidas;
  }

  private urlPredeterminada(ruta: string): string {
    if (this.modo() === 'supabase') {
      return this.almacenVuelos().getPublicUrl(ruta).data.publicUrl;
    }
    return `${this.urlBase()}/${ruta}`;
  }

  /** Borra la imagen por su clave. Una clave que no cumple el formato no borra nada. */
  async borrarImagenVuelo(clave: string): Promise<void> {
    const nombre = CLAVE_VUELO.exec(clave)?.[1];
    if (!nombre) {
      return;
    }
    if (this.modo() === 'supabase') {
      await this.almacenVuelos().remove([nombre]);
      return;
    }
    try {
      await unlink(join(this.carpetaVuelos, nombre));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  private urlBase(): string {
    return this.config.getOrThrow<string>('BACKEND_URL').replace(/\/+$/, '');
  }

  private modo(): string {
    return this.config.getOrThrow<string>('STORAGE_MODE');
  }

  private almacen() {
    if (!this.supabase) {
      throw new Error('El cliente de Supabase no está configurado.');
    }
    return this.supabase.storage.from(
      this.config.getOrThrow<string>('SUPABASE_BUCKET_PERFILES'),
    );
  }

  private almacenVuelos() {
    if (!this.supabase) {
      throw new Error('El cliente de Supabase no está configurado.');
    }
    return this.supabase.storage.from(
      this.config.getOrThrow<string>('SUPABASE_BUCKET_VUELOS'),
    );
  }

  private archivoInvalido(mensaje: string): ErrorApi {
    return new ErrorApi(400, CODIGOS_ERROR.ARCHIVO_INVALIDO, mensaje);
  }
}
