# Aerolink - backend

Está hecha con **NestJS 11** (TypeScript), **PostgreSQL 17** y **TypeORM**. Todas las rutas cuelgan de `/api`.

## En línea

- API: https://aerolink-api-5689.onrender.com/api
- Estado del servicio: `/api/salud` responde `{"estado":"ok"}` y comprueba también la conexión con la base de datos.

La API gratuita de Render se duerme tras unos minutos sin tráfico; la primera petición después de un rato puede tardar en responder.

## Puesta en marcha

```bash
# 1. Desde la raíz del repositorio: PostgreSQL local (puerto 5433)
docker compose up -d

# 2. Desde backend/
npm install
cp .env.example .env      # en Windows (PowerShell): copy .env.example .env
```

Abre `.env` y define al menos `ROOT_CORREO`, `ROOT_PASSWORD_INICIAL` (contraseña segura) y `JWT_SECRET` (un valor largo y aleatorio). Los demás valores de ejemplo sirven para ejecutar en local.

```bash
# 3. Migraciones y cuenta root
npm run db:preparar       # migration:run + seed:root

# 4. Servidor en modo desarrollo
npm run start:dev         # http://localhost:3000/api (prueba: /api/salud)
```

`docker compose up -d` crea dos bases: `aerolink` (desarrollo) y `aerolink_test` (pruebas e2e).

## Comandos

| Script | Qué hace |
|---|---|
| `npm run start:dev` | Servidor con recarga automática |
| `npm run start:prod` | Ejecuta la versión compilada (`dist/main`); es el comando de producción |
| `npm run build` | Compila a `dist/` |
| `npm run lint` / `lint:check` | ESLint corrigiendo / solo revisando (el CI usa `lint:check`) |
| `npm test` | Pruebas unitarias (Jest) |
| `npm run test:e2e` | Pruebas de integración contra `aerolink_test` (Docker debe estar arriba; usa `MAIL_MODE=memoria`) |
| `npm run migration:run` / `migration:revert` | Aplica / deshace la última migración |
| `npm run migration:generate` / `migration:create` | Genera una migración desde las entidades / crea una vacía |
| `npm run seed:root` | Crea la cuenta root si no existe y sincroniza su usuario y correo (idempotente) |
| `npm run db:preparar` | `migration:run` y `seed:root` |
| `npm run seed:demo` | Datos de demostración (ver más abajo). Solo a mano; se niega con `NODE_ENV=production` |
| `npm run imagenes:subir` | Sube una vez al bucket `vuelos` las imágenes predeterminadas. Solo con `STORAGE_MODE=supabase` |
| `npm run recomendaciones:generar` | Genera y envía a mano las recomendaciones (normalmente las envía la tarea interna) |

La semilla de root también corre al iniciar la aplicación. Si `ROOT_USUARIO`, `ROOT_CORREO` o `ROOT_PASSWORD_INICIAL` no son válidos, o el usuario o el correo ya los usa otra cuenta, la aplicación no arranca y dice por qué. La contraseña solo se usa al crear a root.

## Configuración

Todas las variables están documentadas en `.env.example`. Las más relevantes:

| Variable | Descripción |
|---|---|
| `PORT` | Puerto de la API (3000 por defecto) |
| `FRONTEND_URL`, `BACKEND_URL` | Direcciones del frontend (CORS y enlaces de correo) y del backend |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL` | Conexión a PostgreSQL. Los valores de ejemplo corresponden al `docker compose` incluido. En Supabase: host del *Session pooler* y `DB_SSL=true` |
| `JWT_SECRET`, `JWT_EXPIRES_IN_SECONDS` | Firma y vigencia (en segundos) del token de sesión |
| `TURNSTILE_SECRET_KEY` | Clave secreta de Cloudflare Turnstile (la del ejemplo es de pruebas y siempre aprueba) |
| `ROOT_USUARIO`, `ROOT_CORREO`, `ROOT_PASSWORD_INICIAL` | Datos de la cuenta root, que se crea una sola vez |
| `MAIL_MODE` | `consola` (desarrollo), `memoria` (pruebas) o `brevo` (envío real; requiere `BREVO_API_KEY` y `BREVO_SENDER_EMAIL`) |
| `STORAGE_MODE` | `local` (carpeta `uploads/`) o `supabase` (requiere `SUPABASE_URL`, `SUPABASE_SECRET_KEY` y los buckets `SUPABASE_BUCKET_PERFILES` y `SUPABASE_BUCKET_VUELOS`) |
| `DEMO_CONTRASENA` | Solo para `seed:demo`; no la usa la aplicación. Nunca en producción |

La aplicación valida el entorno al arrancar: con `NODE_ENV=production` rechaza `MAIL_MODE=consola` y `MAIL_MODE=memoria`.

## Tareas internas

Cuatro tareas corren dentro del propio proceso con `setInterval`, cada 5 minutos, sin dependencias adicionales:

| Tarea | Qué hace |
|---|---|
| Vencimiento | Marca como VENCIDAS las reservas no pagadas a las 24 horas |
| Vuelos realizados | Marca como REALIZADOS los vuelos que ya salieron |
| Reembolso automático | Reembolsa las reservas pendientes de una solución tras una cancelación por fuerza mayor |
| Recomendaciones | Calcula y envía por correo los vuelos recomendados a quienes llevan 24 horas sin actividad |

Como corren en el proceso de la API, el servicio debe estar despierto para que se ejecuten.

## Datos de demostración (`seed:demo`)

`npm run seed:demo` carga **31 vuelos** con fechas relativas al momento en que se corre (nacionales e internacionales, con y sin promoción, uno CANCELADO, uno REALIZADO, uno casi agotado, uno agotado, uno con primera en 0, uno con ventas en ambas clases y varios que salen en minutos u horas), sus sillas, noticias de tipo VUELO y PROMOCION, imágenes propias de muestra y los clientes de prueba (`@example.test`), más un comprador por reserva. No envía correos. Todos los clientes de prueba y `admin.demo` usan la contraseña de `DEMO_CONTRASENA`.

| Cuenta | Qué tiene |
|---|---|
| `laura.demo` (adulta) | Tarjeta de crédito vigente con saldo y una de débito vencida. Reservas: una que vence en unos 15 minutos (vuelo 20), una vencida (vuelo 6), una compra de un vuelo que sale en 50 minutos (vuelo 26), una compra cancelable de 2 tiquetes (vuelo 17), una de un vuelo ya realizado (vuelo 2) y un carrito con un vuelo sin cupo (vuelo 25) |
| `mateo.demo` (menor de edad) | Cumple 15 años el día que se corre la semilla, con tarjeta de identidad; sin tarjetas, porque un menor no puede registrarlas |
| `camila.demo` | Sin reservas; sirve para comprar desde cero y probar búsquedas guardadas. Tiene un mensaje respondido y uno pendiente |
| `andres.demo` | Compra la reserva de la cancelación sembrada: una solución ya elegida, una pendiente de elegir y una reembolsada automáticamente |
| `sofia.demo` | Recomendaciones: dos compras de hace 8 días, tres búsquedas y 48 horas sin actividad |
| `admin.demo` | Administrador de demostración; responde los mensajes de `camila.demo`. Se crea solo si no existe y no se borra al repetir la semilla |

Además deja un vuelo con el check-in abierto (sale en unas 20 horas) con una compra de 3 viajeros; al terminar, el script imprime el código de reserva y los documentos para probar `/check-in`. Cada tarjeta vigente recibe una recarga de 50.000.000 y el saldo siempre es la suma de sus movimientos.

- Necesita `DEMO_CONTRASENA` en `.env`: de 8 a 64 caracteres, con mayúscula, minúscula, número y carácter especial. Solo la usa este script.
- **Borra y recrea** los datos de vuelos (vuelos, sillas, promociones, noticias, reservas, carritos, tiquetes, viajeros, movimientos financieros, check-ins, recomendaciones y resoluciones), las imágenes de los vuelos del almacenamiento y los clientes `@example.test` con sus búsquedas. También borra las **tarjetas, viajeros y carritos de todos los clientes**, no solo los de prueba. No toca a administradores ni a root. Los códigos de vuelo y de reserva continúan su numeración.
- Es todo o nada: va en una transacción; si algo falla, la base queda como estaba.

## Pruebas

```bash
npm test               # unitarias
npm run test:e2e       # integración (requiere docker compose up -d)
npm run lint:check     # estilo
npm run build          # compilación
```

Las pruebas unitarias viven junto a cada archivo (`*.spec.ts`) y las de integración en `test/` (`*.e2e-spec.ts`), con pruebas de concurrencia para la billetera y las reservas. El CI de GitHub Actions (`.github/workflows/ci.yml`) las ejecuta en cada cambio.

## Estructura

```
src/
├─ auth/             registro, inicio de sesión, recuperación y cambio de contraseña
├─ usuarios/         cuentas, perfil y cuenta root
├─ administradores/  gestión de administradores (solo root)
├─ vuelos/           vuelos, promociones, fuerza mayor y tareas de vuelos realizados y reembolso
├─ ubicaciones/      países, departamentos y ciudades
├─ reservas/         búsqueda, reserva, carrito, compras, pagos, cancelaciones y tarea de vencimiento
├─ finanzas/         tarjetas, billetera y movimientos
├─ check-in/         check-in, pasabordo en PDF y cambio de silla
├─ noticias/         noticias y promociones
├─ mensajeria/       mensajes de clientes y respuestas del administrador
├─ recomendaciones/  vuelos recomendados y su tarea de correo
├─ chatbot/          asistente de búsqueda por reglas
├─ captcha/          verificación de Cloudflare Turnstile
├─ correo/           envío de correos (consola, memoria o Brevo)
├─ almacenamiento/   imágenes en disco local o en Supabase
├─ demo/             datos y lógica de la semilla de demostración
├─ database/         conexión, migraciones y scripts (semillas, imágenes, recomendaciones)
└─ common/           validaciones, errores, seguridad y configuración compartidas
test/                pruebas de integración
semillas/imagenes/   imágenes predeterminadas de ciudades y la genérica
```

## Rutas principales

Todas bajo `/api`; las protegidas exigen el token de sesión y el rol correspondiente.

| Grupo | Rutas |
|---|---|
| Sesión y cuentas | `/auth`, `/usuarios`, `/usuarios/yo/perfil`, `/administradores` |
| Catálogo | `/vuelos`, `/ubicaciones`, `/ciudades`, `/noticias` |
| Compra | `/reservas`, `/carrito`, `/compras`, `/pagos`, `/historial`, `/billetera` |
| Después de comprar | `/mensajes`, `/recomendaciones`, `/chatbot` |
| Administración | `/admin/vuelos`, `/admin/vuelos/:codigo/promociones`, `/admin/mensajes` |
| Estado | `/salud` |