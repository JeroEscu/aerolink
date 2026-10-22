import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import './entorno-e2e';

/** globalSetup: deja `aerolink_test` con todas las migraciones aplicadas. */
export default function prepararBaseE2e(): void {
  execSync('npm run migration:run', {
    cwd: resolve(__dirname, '..'),
    env: process.env,
    stdio: 'pipe',
  });
}
