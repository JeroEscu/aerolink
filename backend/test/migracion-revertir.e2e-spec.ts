import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';

const NUEVAS = [
  'ciudad',
  'vuelo',
  'silla',
  'promocion',
  'noticia',
  'busqueda',
  'reserva',
  'tiquete',
  'viajero',
  'tarjeta_simulada',
  'movimiento_financiero',
  'resolucion_afectacion',
];
const DEL_SPRINT_1 = [
  'usuario',
  'cliente',
  'recuperacion_contrasena',
  'pais',
  'departamento',
  'municipio',
];

const npm = (script: string) =>
  execSync(`npm run ${script}`, {
    cwd: resolve(__dirname, '..'),
    env: process.env,
    stdio: 'pipe',
  });

describe('Migración BaseDeVuelos: revertir y volver a aplicar (e2e)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    // No deja a root a las demás suites.
    await limpiarBase(ds);
    await app.close();
  });

  const tablasExistentes = async (): Promise<string[]> => {
    const filas: { tablename: string }[] = await ds.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    return filas.map((f) => f.tablename);
  };

  const secuencia = async (): Promise<unknown[]> =>
    ds.query(
      `SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 'seq_codigo_reserva'`,
    );

  const cuentasRoot = async (): Promise<string> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM usuario WHERE tipo = 'ROOT'`,
    );
    return filas[0].n;
  };

  it('B1.1: revertir quita las tablas nuevas y deja las del sprint 1; aplicar de nuevo las devuelve con la semilla', async () => {
    await limpiarBase(ds);
    await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    expect(await cuentasRoot()).toBe('1');
    try {
      npm('migration:revert');
      let tablas = await tablasExistentes();
      for (const tabla of NUEVAS) {
        expect(tablas).not.toContain(tabla);
      }
      for (const tabla of DEL_SPRINT_1) {
        expect(tablas).toContain(tabla);
      }
      expect(await secuencia()).toHaveLength(0);
      const paises: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM pais`,
      );
      expect(paises[0].n).toBe('249');
      expect(await cuentasRoot()).toBe('1');

      npm('migration:run');
      tablas = await tablasExistentes();
      for (const tabla of NUEVAS) {
        expect(tablas).toContain(tabla);
      }
      expect(await secuencia()).toHaveLength(1);
      const ciudades: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM ciudad`,
      );
      expect(ciudades[0].n).toBe('37');
      expect(await cuentasRoot()).toBe('1');
    } finally {
      // Si algo falló a medias, deja la base con todas las migraciones.
      npm('migration:run');
    }
  }, 120_000);
});
