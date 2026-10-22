import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';

/**
 * `npm run seed:root`. Al iniciar el contexto, SemillaRootService corre la
 * semilla (OnApplicationBootstrap); aquí solo se arranca y se cierra.
 */
async function ejecutar(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  await app.close();
}

ejecutar().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido.');
  process.exit(1);
});
