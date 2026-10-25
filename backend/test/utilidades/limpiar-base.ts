import { DataSource } from 'typeorm';

const CONSERVADAS = ['migrations', 'pais', 'departamento', 'municipio'];

/**
 * Vacía las tablas de datos entre pruebas. No toca la de migraciones ni los
 * catálogos de lugares (`pais`, `departamento`, `municipio`), que siembra la migración.
 */
export async function limpiarBase(dataSource: DataSource): Promise<void> {
  const tablas: { tablename: string }[] = await dataSource.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> ALL($1)`,
    [CONSERVADAS],
  );
  if (tablas.length === 0) {
    return;
  }
  const lista = tablas.map((t) => `"${t.tablename}"`).join(', ');
  await dataSource.query(`TRUNCATE ${lista} RESTART IDENTITY CASCADE`);
}
