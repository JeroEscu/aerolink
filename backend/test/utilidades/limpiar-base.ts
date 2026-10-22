import { DataSource } from 'typeorm';

/** Vacía todas las tablas de datos (no la de migraciones) entre pruebas. */
export async function limpiarBase(dataSource: DataSource): Promise<void> {
  const tablas: { tablename: string }[] = await dataSource.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> $1`,
    ['migrations'],
  );
  if (tablas.length === 0) {
    return;
  }
  const lista = tablas.map((t) => `"${t.tablename}"`).join(', ');
  await dataSource.query(`TRUNCATE ${lista} RESTART IDENTITY CASCADE`);
}
