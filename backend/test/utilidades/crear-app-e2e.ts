import { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AppModule } from '../../src/app.module';
import { CaptchaModule } from '../../src/captcha/captcha.module';
import { CorreoModule } from '../../src/correo/correo.module';
import { configurarApp } from '../../src/configurar-app';
import { ControladorPruebas } from './controlador-pruebas';

/**
 * Crea la aplicación con la misma configuración que main.ts.
 * `personalizar` permite sobrescribir proveedores (por ejemplo, el CAPTCHA).
 * Por defecto el límite de peticiones (ThrottlerGuard) se desactiva para que
 * las pruebas no dependan del tiempo ni del orden; `{ conLimite: true }` lo
 * deja activo, con el mismo límite del código.
 */
export async function crearAppE2e(
  personalizar?: (constructor: TestingModuleBuilder) => TestingModuleBuilder,
  opciones: { conLimite?: boolean } = {},
): Promise<NestExpressApplication> {
  let constructor = Test.createTestingModule({
    imports: [AppModule, CorreoModule, CaptchaModule],
    controllers: [ControladorPruebas],
  });
  if (!opciones.conLimite) {
    constructor = constructor
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true });
  }
  if (personalizar) {
    constructor = personalizar(constructor);
  }
  const modulo = await constructor.compile();
  const app = modulo.createNestApplication<NestExpressApplication>();
  configurarApp(app);
  await app.init();
  return app;
}
