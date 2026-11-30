import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { join } from 'node:path';
import { CARPETA_UPLOADS } from './almacenamiento/almacenamiento.service';
import {
  CARPETA_CIUDADES,
  CARPETA_IMAGENES_SEMILLA,
  IMAGEN_GENERICA,
  PREFIJO_CIUDADES,
  rutaImagenGenerica,
} from './almacenamiento/imagenes-predeterminadas';
import { origenFrontend } from './common/config/origen-frontend';
import { proxiesDeConfianza } from './common/config/validar-entorno';
import { fabricaErroresValidacion } from './common/errores/fabrica-errores-validacion';

/**
 * Configuración común de la aplicación. La usan main.ts y las pruebas e2e,
 * así las pruebas ejercitan la misma configuración que producción.
 */
export function configurarApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);

  // Detrás de un proxy, `req.ip` sale de `X-Forwarded-For` saltando n proxies.
  // Sin la variable (o en 0) la cabecera se ignora.
  const proxies = proxiesDeConfianza(config.get<string>('TRUST_PROXY')) ?? 0;
  if (proxies > 0) {
    app.set('trust proxy', proxies);
  }

  // La imagen local se pide desde otro origen (el frontend): CORP cross-origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: origenFrontend(config.get<string>('FRONTEND_URL')),
  });
  if (config.get<string>('STORAGE_MODE') === 'local') {
    app.useStaticAssets(CARPETA_UPLOADS, { prefix: '/archivos' });
    // Imágenes predeterminadas: solo las de ciudad y la genérica (vuelo2 y vuelo3 no se exponen).
    app.useStaticAssets(CARPETA_CIUDADES, {
      prefix: `/${PREFIJO_CIUDADES}`,
      index: false,
    });
    app.use(
      `/${rutaImagenGenerica()}`,
      (req: Request, res: Response, siguiente: NextFunction) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          siguiente();
          return;
        }
        res.sendFile(join(CARPETA_IMAGENES_SEMILLA, IMAGEN_GENERICA));
      },
    );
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
