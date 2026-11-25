import { NestFactory } from '@nestjs/core';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { SubirImagenesModule } from '../almacenamiento/subir-imagenes.module';

/**
 * `npm run imagenes:subir`: sube al bucket `vuelos` de Supabase las imágenes
 * predeterminadas (las de ciudad y la genérica). Idempotente (upsert). Solo con
 * `STORAGE_MODE=supabase`; la configuración sale del entorno que ya carga la app.
 */
async function ejecutar(): Promise<void> {
  const app = await NestFactory.createApplicationContext(SubirImagenesModule, {
    logger: ['warn', 'error'],
  });
  try {
    const rutas = await app.get(AlmacenamientoService).subirPredeterminadas();
    console.log(`Subidas ${rutas.length} imágenes predeterminadas.`);
    for (const ruta of rutas) {
      console.log(`- ${ruta}`);
    }
  } finally {
    await app.close();
  }
}

ejecutar().catch((error: unknown) => {
  // Solo el mensaje: nunca claves ni la pila.
  console.error(
    error instanceof Error ? error.message : 'imagenes:subir falló.',
  );
  process.exit(1);
});
