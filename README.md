# Aerolink

Sistema web de gestión, reserva y compra de tiquetes aéreos. Proyecto del Laboratorio de Software, Universidad Tecnológica de Pereira (UTP), 2026.

**Autores:** Valentina Murillo Muñoz, Ivanna Ramírez Morales y Jerónimo Escudero Cuartas.

## Qué incluye

La aplicación distingue tres tipos de usuario: **cliente**, **administrador** y **root** (cuenta única que administra a los administradores).

| Quién | Qué puede hacer |
|---|---|
| Visitante | Registrarse como cliente (cuatro pasos, foto opcional y suscripción a noticias), buscar vuelos, ver la ficha de cada vuelo y leer las noticias |
| Cliente | Iniciar sesión con CAPTCHA, reservar, usar el carrito, pagar con tarjetas guardadas y billetera, cancelar con reembolso, hacer check-in (con pasabordo en PDF) y cambiar de silla, escribir mensajes, usar el asistente de búsqueda y ver vuelos recomendados y su correo semanal |
| Administrador | Completar su registro al primer ingreso, gestionar vuelos, promociones y fuerza mayor, publicar noticias y responder los mensajes de los clientes |
| Root | Crear administradores (con clave temporal por correo), listarlos, desactivarlos, reactivarlos y eliminarlos |
| Todos | Cierre automático de la sesión tras 30 minutos de inactividad, recuperación y cambio de contraseña y edición del perfil |

## En línea

- Backend: https://aerolink-api-5689.onrender.com/api (estado en `/api/salud`).
- URL del frontend: https://aerolink-ak3.pages.dev

## Tecnologías

| Capa | Tecnología |
|---|---|
| Frontend | Angular 22 y Angular Material |
| Backend | NestJS 11 (API REST bajo `/api`) y TypeORM |
| Base de datos | PostgreSQL 17 |
| Servicios externos | Cloudflare Turnstile (CAPTCHA), Brevo (correo) y Supabase (base de datos y archivos) |
| Despliegue | Render (backend) y Cloudflare Pages (frontend) |

## Requisitos

- [Node.js](https://nodejs.org/) 24 (la versión exacta está en `.nvmrc`) y npm
- [Docker](https://www.docker.com/) para la base de datos local
- [Git](https://git-scm.com/)

## Puesta en marcha

Desde la raíz del repositorio:

```bash
# 1. Base de datos local (PostgreSQL en el puerto 5433)
docker compose up -d

# 2. Backend
cd backend
npm install
cp .env.example .env        # en Windows (PowerShell): copy .env.example .env
```

Abre `backend/.env` y define al menos `ROOT_CORREO`, `ROOT_PASSWORD_INICIAL` (contraseña segura) y `JWT_SECRET` (un valor largo y aleatorio). Los demás valores de ejemplo sirven para ejecutar en local.

```bash
npm run db:preparar         # aplica las migraciones y crea la cuenta root
npm run start:dev           # API en http://localhost:3000/api
```

En otra terminal, desde la raíz del repositorio:

```bash
cd frontend
npm install
npm start                   # aplicación en http://localhost:4200
```

Para comprobar el backend, abre `http://localhost:3000/api/salud`.

### Cómo probar el flujo completo

1. Abre `http://localhost:4200` y crea una cuenta de cliente desde **Registrarse**.
2. Inicia sesión como **root** con el usuario y la contraseña definidos en `backend/.env` (`ROOT_USUARIO`, `ROOT_PASSWORD_INICIAL`) y crea un administrador desde **Administradores**.
3. Con `MAIL_MODE=consola`, los correos (clave temporal del administrador y enlace de recuperación) aparecen en la terminal del backend en lugar de enviarse.

## Configuración

Las variables de entorno están documentadas en `backend/.env.example`. Las más relevantes:

| Variable | Descripción |
|---|---|
| `DB_*` | Conexión a PostgreSQL (los valores por defecto corresponden al `docker compose` incluido) |
| `JWT_SECRET`, `JWT_EXPIRES_IN_SECONDS` | Firma y vigencia (en segundos) del token de sesión |
| `FRONTEND_URL`, `BACKEND_URL` | Direcciones del frontend (CORS y enlaces de correo) y del backend |
| `TURNSTILE_SECRET_KEY` | Clave secreta de Cloudflare Turnstile (la incluida es de pruebas y siempre aprueba) |
| `MAIL_MODE` | `consola` (desarrollo), `memoria` (pruebas) o `brevo` (envío real; requiere `BREVO_API_KEY` y `BREVO_SENDER_EMAIL`) |
| `STORAGE_MODE` | `local` (carpeta `backend/uploads`) o `supabase` (requiere `SUPABASE_URL` y `SUPABASE_SECRET_KEY`) |
| `ROOT_USUARIO`, `ROOT_CORREO`, `ROOT_PASSWORD_INICIAL` | Datos de la cuenta root, que se crea una sola vez |

## Pruebas

```bash
# Backend (desde backend/; para las e2e, Docker debe estar activo)
npm test                    # pruebas unitarias
npm run test:e2e            # pruebas de integración contra una base de pruebas
npm run lint:check          # análisis de estilo
npm run build               # compilación

# Frontend (desde frontend/)
npm test -- --watch=false   # pruebas unitarias (Vitest)
npm run lint
npm run build
```

Cada cambio ejecuta estas pruebas automáticamente en GitHub Actions (`.github/workflows/ci.yml`).

## Estructura del repositorio

```
backend/
├─ src/
│  ├─ auth/             registro, inicio de sesión, recuperación y cambio de contraseña
│  ├─ usuarios/         cuentas, perfil y cuenta root
│  ├─ administradores/  gestión de administradores (solo root)
│  ├─ vuelos/           vuelos, promociones y fuerza mayor
│  ├─ ubicaciones/      países y ciudades
│  ├─ reservas/         búsqueda, reserva, carrito y cancelaciones
│  ├─ finanzas/         tarjetas, billetera y pagos
│  ├─ check-in/         check-in, pasabordo y cambio de silla
│  ├─ noticias/         noticias y avisos
│  ├─ mensajeria/       mensajes de clientes y bandeja del administrador
│  ├─ chatbot/          asistente por reglas
│  ├─ recomendaciones/  vuelos recomendados y correo semanal
│  ├─ captcha/          verificación de Cloudflare Turnstile
│  ├─ correo/           envío de correos y plantillas
│  ├─ almacenamiento/   fotos de perfil e imágenes de vuelos
│  ├─ database/         migraciones, semillas y configuración de TypeORM
│  └─ common/           validaciones, errores y utilidades compartidas
└─ test/                pruebas de integración (e2e)
frontend/
├─ scripts/             verificación de la compilación de producción
└─ src/app/
   ├─ features/         pantallas (inicio, búsqueda, reserva, pago, billetera, check-in, noticias, mensajes, administración…)
   ├─ core/             sesión, rutas protegidas y manejo de errores
   ├─ compartido/       componentes reutilizables
   └─ layout/           barra superior
docker/                 configuración de la base de datos local
```

## Despliegue

El backend corre en Render y el frontend en Cloudflare Pages; la base de datos y las imágenes están en Supabase y el correo sale por Brevo. Ambos servicios se despliegan solos con cada cambio fusionado en `main`. Las cuentas, claves y variables se configuran a mano en cada panel.

### Orden de los pasos

1. En Supabase, desde `main`, aplicar las migraciones pendientes y subir las imágenes predeterminadas (ver «Operación»).
2. Crear el servicio de Render con sus variables y comprobar que `/api/salud` responde 200.
3. Crear el proyecto de Cloudflare Pages.
4. Con la URL final de Pages, cargar `FRONTEND_URL` en Render (sin barra final) y agregar su hostname en el widget de Turnstile (Hostname management).
5. Verificar en línea y, unos días antes de la presentación, activar el pinger.

### Backend en Render

| Campo | Valor |
|---|---|
| Lenguaje | Node (la versión sale de `.nvmrc`) |
| Rama | `main` |
| Directorio raíz | `backend` |
| Comando de compilación | `npm ci --include=dev && npm run build` |
| Comando de inicio | `npm run start:prod` |
| Instancia | Free |
| Health Check Path | `/api/salud` |
| Auto-Deploy | On Commit |
| Región | la más cercana a la del proyecto de Supabase |

Variables de entorno de producción (los secretos se cargan a mano; aquí no hay valores):

| Variable | Valor o nota |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | la fija Render; no se escribe |
| `TRUST_PROXY` | `1` (si la IP real no se detecta bien, probar con `2`) |
| `FRONTEND_URL` | URL de Pages, sin barra final |
| `BACKEND_URL` | `https://aerolink-api-5689.onrender.com`, sin `/api` ni barra final |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Session pooler de Supabase |
| `DB_SSL` | `true` |
| `JWT_SECRET`, `JWT_EXPIRES_IN_SECONDS` | secreto largo y aleatorio; `1800` |
| `TURNSTILE_SECRET_KEY` | clave secreta real del widget |
| `ROOT_USUARIO`, `ROOT_CORREO`, `ROOT_PASSWORD_INICIAL` | datos de root |
| `MAIL_MODE` | `brevo` (con `consola` o `memoria` la aplicación no arranca en producción) |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | remitente verificado en Brevo |
| `STORAGE_MODE` | `supabase` (el disco de Render no es permanente) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | del proyecto de Supabase |
| `SUPABASE_BUCKET_PERFILES`, `SUPABASE_BUCKET_VUELOS` | `perfiles` y `vuelos` (buckets públicos) |

`DEMO_CONTRASENA` no va en Render: solo se usa con `seed:demo`, desde el computador.

### Frontend en Cloudflare Pages

1. Workers & Pages, Create, Pages, Connect to Git, y elegir este repositorio.
2. Nombre del proyecto: `aerolink` (si está tomado, Cloudflare agrega un sufijo; esa es la URL que se usa en todo lo demás).
3. Rama de producción: `main`. Framework preset: `None`.
4. Comando de compilación: `npm run build`. Directorio de salida: `dist/frontend/browser`. Directorio raíz (avanzado): `frontend`.
5. Variable de entorno (Production): `NODE_VERSION` = `24`.
6. Guardar y desplegar. Después, en Settings, Builds, Branch control, dejar los despliegues automáticos de ramas de vista previa en `None`.

Al compilar, `npm run build` ejecuta `scripts/verificar-build.mjs`, que falla si la salida apunta a `localhost:3000`, usa la clave de prueba de Turnstile o incluye `404.html` o `_redirects`. Las rutas de Angular funcionan con el comportamiento de aplicación de una sola página de Pages.

### Servicio gratuito y pinger

El servicio gratuito de Render se duerme tras unos minutos sin tráfico y el primer acceso tarda en responder. Para evitarlo, un monitor HTTP gratuito (por ejemplo UptimeRobot) consulta `https://aerolink-api-5689.onrender.com/api/salud` cada 10 minutos; conviene activarlo unos días antes de la presentación y mantenerlo hasta que termine la calificación. También mantiene activo el proyecto de Supabase.

### Operación

Con Render activo, el backend local usa solo la base de Docker. Contra Supabase solo se corren a mano, desde `backend/` con los datos de Supabase en `.env`:

```bash
npm run migration:run       # migraciones pendientes
npm run imagenes:subir      # una vez: imágenes predeterminadas (requiere STORAGE_MODE=supabase)
npm run seed:demo           # opcional: datos de demostración; borra y recrea vuelos, reservas y clientes de prueba
```

Después, restaura en `.env` los valores de la base de Docker.
