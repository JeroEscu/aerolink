import { NestFactory } from '@nestjs/core';
import { SemillaDemoModule } from '../demo/semilla-demo.module';
import {
  ErrorSemillaDemo,
  SemillaDemoService,
} from '../demo/semilla-demo.service';

/**
 * `npm run seed:demo`: solo a mano y nunca en producción. Borra y recrea los
 * datos de vuelos y los clientes `@example.test` de la base a la que apunta `.env`.
 */
async function ejecutar(): Promise<void> {
  const app = await NestFactory.createApplicationContext(SemillaDemoModule, {
    logger: ['warn', 'error'],
  });
  try {
    const resumen = await app.get(SemillaDemoService).ejecutar();
    console.log(resumen);
  } finally {
    await app.close();
  }
}

ejecutar().catch((error: unknown) => {
  // Solo el mensaje: nunca contraseñas, claves ni la pila.
  console.error(
    error instanceof ErrorSemillaDemo
      ? error.message
      : 'seed:demo falló. No se dejó nada a medias en la base de datos.',
  );
  process.exit(1);
});
