import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { detectarTipoImagen } from './detectar-tipo-imagen';

export const CLIENTE_SUPABASE = 'CLIENTE_SUPABASE';
export const CARPETA_UPLOADS_TOKEN = 'CARPETA_UPLOADS';

/** `backend/uploads`, igual desde `src/` (pruebas) y desde `dist/` (producción). */
export const CARPETA_UPLOADS = join(__dirname, '..', '..', 'uploads');

export const TAMANO_MAXIMO_BYTES = 2 * 1024 * 1024;

const NOMBRE_VALIDO = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

/** Guarda imágenes de perfil en disco (`local`) o en Supabase Storage (`supabase`). */
@Injectable()
export class AlmacenamientoService {
  private readonly carpetaPerfiles: string;

  constructor(
    private readonly config: ConfigService,
    @Optional()
    @Inject(CLIENTE_SUPABASE)
    private readonly supabase?: SupabaseClient | null,
    @Optional()
    @Inject(CARPETA_UPLOADS_TOKEN)
    carpetaUploads?: string,
  ) {
    this.carpetaPerfiles = join(carpetaUploads ?? CARPETA_UPLOADS, 'perfiles');
  }

  /**
   * Valida el tipo real y el tamaño sin escribir nada. Lanza ARCHIVO_INVALIDO.
   * El registro la llama antes de crear la cuenta (CU-01, excepción 6).
   */
  validarImagenPerfil(archivo: { buffer: Buffer; size: number }): {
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
    const tipo = this.validarImagenPerfil(archivo);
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

  private archivoInvalido(mensaje: string): ErrorApi {
    return new ErrorApi(400, CODIGOS_ERROR.ARCHIVO_INVALIDO, mensaje);
  }
}
