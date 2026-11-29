import { NestFactory } from '@nestjs/core';
import { CorreoService } from '../correo/correo.service';
import { GenerarRecomendacionesModule } from '../recomendaciones/generar-recomendaciones.module';
import { TareaRecomendacionesService } from '../recomendaciones/tarea-recomendaciones.service';

/**
 * `npm run recomendaciones:generar` (RC3, P7a): una corrida de la tarea interna
 * que fuerza el cálculo (ignora las 24 h) y evalúa el correo con las
 * condiciones normales. Aplica `MAIL_MODE`: con `brevo` envía correos reales a
 * los clientes ACTIVOS que cumplan RC4 (los `@example.test` se omiten).
 */
async function ejecutar(): Promise<void> {
  const app = await NestFactory.createApplicationContext(
    GenerarRecomendacionesModule,
    { logger: ['warn', 'error'] },
  );
  try {
    const resumen = await app
      .get(TareaRecomendacionesService)
      .ejecutar({ forzar: true });
    await app.get(CorreoService).esperarPendientes();
    console.log(
      `Recomendaciones: ${resumen.calculadas} clientes calculados, ${resumen.guardadas} recomendaciones nuevas guardadas y ${resumen.correos} correos enviados.`,
    );
  } finally {
    await app.close();
  }
}

ejecutar().catch((error: unknown) => {
  // Nunca contraseñas, claves ni la pila: solo el código SQLSTATE si lo hay.
  const origen = (error as { driverError?: unknown } | null)?.driverError;
  const codigo = ((origen ?? error) as { code?: unknown } | null)?.code;
  console.error(
    `recomendaciones:generar falló.${typeof codigo === 'string' ? ` Código ${codigo}.` : ''}`,
  );
  process.exit(1);
});
