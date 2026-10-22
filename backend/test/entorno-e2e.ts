/**
 * Variables de entorno de las pruebas e2e. Son valores de prueba, no secretos.
 * Se usa `??=` para que el CI (o la persona) pueda sobrescribirlas.
 * Nunca se lee .env: las pruebas no dependen de la configuración local.
 */
process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3000';
process.env.FRONTEND_URL ??= 'http://localhost:4200';
process.env.BACKEND_URL ??= 'http://localhost:3000';
process.env.DB_HOST ??= 'localhost';
process.env.DB_PORT ??= '5433';
process.env.DB_USER ??= 'aerolink';
process.env.DB_PASSWORD ??= 'aerolink_local';
process.env.DB_NAME ??= 'aerolink_test';
process.env.DB_SSL ??= 'false';
process.env.JWT_SECRET ??= 'secreto-solo-para-pruebas-e2e';
process.env.JWT_EXPIRES_IN_SECONDS ??= '1800';
process.env.TURNSTILE_SECRET_KEY ??= '1x0000000000000000000000000000000AA';
process.env.ROOT_USUARIO ??= 'root';
process.env.ROOT_CORREO ??= 'root@aerolink.test';
process.env.ROOT_PASSWORD_INICIAL ??= 'Prueba#2026-E2e';
// Nunca `consola` en pruebas: imprimiría enlaces y contraseñas temporales.
process.env.MAIL_MODE ??= 'memoria';
process.env.STORAGE_MODE ??= 'local';

// Las pruebas nunca deben tocar la base de desarrollo ni la de Supabase.
if (!/_test$/.test(process.env.DB_NAME)) {
  throw new Error(
    'Las pruebas e2e solo pueden usar una base cuyo nombre termine en _test',
  );
}
