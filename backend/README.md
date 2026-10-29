# Aerolink — backend

API REST en NestJS (TypeScript) con PostgreSQL y TypeORM. Todas las rutas cuelgan de `/api`.

## Cómo arrancar

Requisitos: Node según `../.nvmrc` y Docker.

```bash
# 1. Desde la raíz del repositorio: PostgreSQL local (puerto 5433)
docker compose up -d

# 2. Desde backend/
npm install
cp .env.example .env      # y ajusta los valores (ROOT_CORREO, ROOT_PASSWORD_INICIAL, JWT_SECRET)

# 3. Migraciones y cuenta root
npm run db:preparar       # migration:run + seed:root

# 4. Servidor en modo desarrollo
npm run start:dev
```

`docker compose up -d` crea dos bases: `aerolink` (desarrollo) y `aerolink_test` (pruebas e2e).

## Scripts

| Script | Qué hace |
|---|---|
| `npm run start:dev` | Servidor con recarga |
| `npm run build` | Compila para producción |
| `npm run lint` / `lint:check` | ESLint corrigiendo / solo revisando (el CI usa `lint:check`) |
| `npm test` | Pruebas unitarias |
| `npm run test:e2e` | Pruebas e2e contra `aerolink_test` (Docker debe estar arriba) |
| `npm run migration:run` / `migration:revert` | Aplica / deshace la última migración |
| `npm run seed:root` | Crea la cuenta root si no existe y sincroniza su usuario y correo (idempotente) |
| `npm run db:preparar` | `migration:run` y `seed:root` |

La semilla de root también corre al iniciar la aplicación. Si `ROOT_USUARIO`, `ROOT_CORREO` o `ROOT_PASSWORD_INICIAL` no son válidos, o el usuario o el correo ya los usa otra cuenta, la aplicación no arranca y dice por qué. La contraseña solo se usa al crear a root.

## Correo y almacenamiento en desarrollo

- `MAIL_MODE=consola` escribe los correos en la terminal; `memoria` es para las pruebas; `brevo` solo para la demo y producción.
- `STORAGE_MODE=local` guarda las imágenes en `uploads/` y las sirve en `/archivos`.

- Con `STORAGE_MODE=local` las fotos de perfil van en `uploads/perfiles/` y las imágenes de vuelo en `uploads/vuelos/`.
- `/recursos` sirve en los dos modos los archivos versionados de `recursos/` (por ahora `vuelo-por-defecto.svg`, la ilustración de un vuelo sin imagen).
- Con `STORAGE_MODE=supabase` hace falta, además de `SUPABASE_BUCKET_PERFILES`, la variable `SUPABASE_BUCKET_VUELOS` (bucket `vuelos`, público, creado a mano).
