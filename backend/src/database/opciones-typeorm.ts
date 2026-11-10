import { ConfigService } from '@nestjs/config';

/**
 * Opciones de TypeORM compartidas por la aplicación y por `seed:demo`.
 * `synchronize` siempre en `false`: el esquema solo cambia con migraciones (BD-2).
 */
export function opcionesTypeOrm(config: ConfigService) {
  return {
    type: 'postgres' as const,
    host: config.getOrThrow<string>('DB_HOST'),
    port: Number(config.getOrThrow('DB_PORT')),
    username: config.getOrThrow<string>('DB_USER'),
    password: config.getOrThrow<string>('DB_PASSWORD'),
    database: config.getOrThrow<string>('DB_NAME'),
    ssl:
      config.getOrThrow<string>('DB_SSL') === 'true'
        ? { rejectUnauthorized: false }
        : false,
    autoLoadEntities: true,
    synchronize: false, // el esquema solo cambia con migraciones
  };
}
