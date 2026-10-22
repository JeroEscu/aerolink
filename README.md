# Aerolink

Sistema web de gestión, reserva y compra de tiquetes aéreos. Proyecto del Laboratorio de Software, Universidad Tecnológica de Pereira (UTP), 2026.

**Autores:** Valentina Murillo Muñoz, Ivanna Ramírez Morales y Jerónimo Escudero Cuartas.

## Qué incluye esta entrega

La aplicación distingue tres tipos de usuario: **cliente**, **administrador** y **root** (cuenta única que administra a los administradores). Esta entrega cubre la gestión de cuentas:

| Funcionalidad | Quién la usa |
|---|---|
| Registro de cliente en cuatro pasos, con foto de perfil opcional y suscripción a noticias | Visitante |
| Inicio de sesión con usuario o correo, protegido con CAPTCHA; bloqueo de la cuenta tras tres intentos fallidos | Todos |
| Cierre automático de la sesión tras 30 minutos de inactividad (con aviso previo) | Todos |
| Recuperación y restablecimiento de contraseña mediante un enlace enviado por correo | Cliente y administrador |
| Edición del perfil (datos personales, correo, foto y suscripción a noticias) | Cliente y administrador |
| Cambio de contraseña | Todos |
| Creación de administradores: root escribe un correo y el sistema envía una clave temporal | Root |
| Registro completo del administrador al primer ingreso | Administrador |
| Listado, desactivación, reactivación y eliminación de administradores | Root |

## Tecnologías

| Capa | Tecnología |
|---|---|
| Frontend | Angular 22 y Angular Material |
| Backend | NestJS 11 (API REST bajo `/api`) y TypeORM |
| Base de datos | PostgreSQL 17 |
| Servicios externos | Cloudflare Turnstile (CAPTCHA), Brevo (correo) y Supabase Storage (fotos; opcional) |

El navegador solo se comunica con la API, y la API es lo único que accede a la base de datos.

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
3. Con `MAIL_MODE=consola`, los correos (clave temporal del administrador, enlace de recuperación) aparecen en la terminal del backend en lugar de enviarse.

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

La dirección de la API que usa el frontend está en `frontend/src/environments/environment.ts`.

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
│  ├─ captcha/          verificación de Cloudflare Turnstile
│  ├─ correo/           envío de correos y plantillas
│  ├─ almacenamiento/   fotos de perfil
│  ├─ database/         migraciones y configuración de TypeORM
│  └─ common/           validaciones, errores y utilidades compartidas
└─ test/                pruebas de integración (e2e)
frontend/
└─ src/app/
   ├─ features/         pantallas (inicio, registro, sesión, perfil, administración…)
   ├─ core/             sesión, rutas protegidas y manejo de errores
   ├─ compartido/       componentes reutilizables
   └─ layout/           barra superior
docker/                 configuración de la base de datos local
```
