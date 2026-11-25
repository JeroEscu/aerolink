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
| `npm run seed:demo` | Datos de demostración (ver abajo). Solo a mano; se niega con `NODE_ENV=production` |

La semilla de root también corre al iniciar la aplicación. Si `ROOT_USUARIO`, `ROOT_CORREO` o `ROOT_PASSWORD_INICIAL` no son válidos, o el usuario o el correo ya los usa otra cuenta, la aplicación no arranca y dice por qué. La contraseña solo se usa al crear a root.

## Correo y almacenamiento en desarrollo

- `MAIL_MODE=consola` escribe los correos en la terminal; `memoria` es para las pruebas; `brevo` solo para la demo y producción.
- `STORAGE_MODE=local` guarda las imágenes en `uploads/` y las sirve en `/archivos`.

- Con `STORAGE_MODE=local` las fotos de perfil van en `uploads/perfiles/` y las imágenes de vuelo en `uploads/vuelos/`.
- Imagen de un vuelo: la propia, si no la de su ciudad de destino y, si la ciudad no tiene, la genérica. Las de ciudad están en `semillas/imagenes/ciudades/`: el nombre del archivo es el de la ciudad en minúsculas, sin tildes y con guiones (`nueva-york.jpg`), con extensión `.jpg`, `.png` o `.webp`. La genérica es `semillas/imagenes/vuelo1.jpg`.
- Con `STORAGE_MODE=local`, `/predeterminadas/ciudades/<archivo>` y `/predeterminadas/vuelo1.jpg` sirven esas imágenes. `vuelo2.jpg` y `vuelo3.jpg` no se sirven.
- Con `STORAGE_MODE=supabase`, `npm run imagenes:subir` sube una vez las 20 de ciudad y la genérica al bucket `vuelos` (rutas `predeterminadas/...`, idempotente: repetirlo no duplica nada). Hace falta el bucket público y las variables de Supabase ya configuradas; repítelo si agregas imágenes. Con `STORAGE_MODE=local` se niega. Imprime solo las rutas subidas, nunca claves.
- Con `STORAGE_MODE=supabase` hace falta, además de `SUPABASE_BUCKET_PERFILES`, la variable `SUPABASE_BUCKET_VUELOS` (bucket `vuelos`, público, creado a mano).

## Datos de demostración (`seed:demo`)

`npm run seed:demo` carga 26 vuelos con fechas relativas a hoy (nacionales e internacionales, con y sin promoción, uno CANCELADO, uno REALIZADO, uno casi agotado, uno agotado, uno con primera en 0, uno con ventas en ambas clases y uno que sale en minutos), sus sillas, noticias VUELO y PROMOCION, dos imágenes propias de muestra (vuelos 8 y 24; el resto usa la de su destino) y los clientes `camila.demo`, `andres.demo`, `laura.demo` y `mateo.demo` (`@example.test`), más un comprador por reserva. No envía correos. `camila.demo` queda libre para probar las búsquedas guardadas y `andres.demo` compra la reserva de la cancelación sembrada.

**Casos de Z3.** Son de dos clientes:

- `laura.demo` (adulta): una tarjeta de crédito vigente con saldo y una de débito vencida (último día del mes anterior), sin movimientos. Sus reservas: una RESERVADA que vence en unos 15 minutos (vuelo 20), una VENCIDA (vuelo 6), una compra de un vuelo que sale en 50 minutos (vuelo 26, Cali → Bogotá), una compra cancelable de 2 tiquetes (vuelo 17), una compra de un vuelo realizado (vuelo 2) y un carrito con un ítem de un vuelo sin cupo en económica (vuelo 25). El primer viajero de cada reserva es ella.
- `mateo.demo` (menor de edad: cumple 15 años el día que se corre la semilla, con tarjeta de identidad): sin tarjetas, porque un menor no puede registrarlas ni recargar (O4); en la billetera ve solo el aviso.

Cada tarjeta vigente recibe una RECARGA de 50.000.000; las compras PAGADAS descuentan su saldo con un PAGO y su `saldo_posterior`, de modo que el saldo siempre es la suma de sus movimientos. Los vencimientos de las reservas siguen la regla de las 24 horas (J6) y dependen de la hora en que se corre: **corre `seed:demo` justo antes de mostrar** los casos de la reserva que vence en minutos y del vuelo que sale en 50 minutos.

- Necesita `DEMO_CONTRASENA` en `.env` (contraseña de los clientes de prueba; cumple SEG-1: 8 a 64 caracteres con mayúscula, minúscula, número y carácter especial). Solo la usa este script.
- **Borra y recrea** todos los datos de vuelos (vuelos, sillas, promociones, noticias, reservas, carritos, tiquetes, viajeros, movimientos financieros y resoluciones), las imágenes de los vuelos del almacenamiento y los clientes `@example.test` (con sus búsquedas). También borra las **tarjetas, viajeros y carritos de todos los clientes**, no solo los de prueba (y, en Supabase, también allí). No toca administradores ni root. Los códigos de vuelo y de reserva continúan su numeración.
- Corre contra la base y el almacenamiento a los que apunte `.env` (con `STORAGE_MODE=supabase` sube y borra imágenes del bucket `vuelos`): revisa `DB_*` antes de ejecutarlo. Se niega con `NODE_ENV=production`.
- Es todo o nada: va en una transacción; si algo falla, la base queda como estaba.
- Las imágenes de muestra `vuelo2.jpg` y `vuelo3.jpg` están en `semillas/imagenes/` (no se sirven en público; el script las sube como propias con el servicio de almacenamiento).
