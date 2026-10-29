import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import {
  CARPETA_RECURSOS,
  CARPETA_UPLOADS,
} from './almacenamiento/almacenamiento.service';
import { fabricaErroresValidacion } from './common/errores/fabrica-errores-validacion';

/**
 * Configuración común de la aplicación. La usan main.ts y las pruebas e2e,
 * así las pruebas ejercitan la misma configuración que producción.
 */
export function configurarApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);

  // La imagen local se pide desde otro origen (el frontend): CORP cross-origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.setGlobalPrefix('api');
  app.enableCors({ origin: config.get<string>('FRONTEND_URL') });
  // Archivos versionados del backend (ilustración por defecto del vuelo): en los dos modos.
  app.useStaticAssets(CARPETA_RECURSOS, { prefix: '/recursos' });
  if (config.get<string>('STORAGE_MODE') === 'local') {
    app.useStaticAssets(CARPETA_UPLOADS, { prefix: '/archivos' });
  }
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // descarta campos que el DTO no declara
      forbidNonWhitelisted: true, // y rechaza la petición si llegan
      transform: true, // convierte tipos según el DTO
      exceptionFactory: fabricaErroresValidacion,
    }),
  );
}
