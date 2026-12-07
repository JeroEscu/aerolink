# Aerolink

Sistema web de gestión, reserva y compra de tiquetes aéreos. Proyecto de Laboratorio de Software, Universidad Tecnológica de Pereira (UTP), 2026.

**Autores:** Valentina Murillo Muñoz, Ivanna Ramírez Morales y Jerónimo Escudero Cuartas.

## Qué incluye

La aplicación distingue tres tipos de usuario: **cliente**, **administrador** y **root** (cuenta única que gestiona a los administradores).

| Quién | Qué puede hacer |
|---|---|
| Visitante | Registrarse como cliente, buscar vuelos, ver la ficha de cada vuelo, leer las noticias, interactuar con el asistente virtual y realizar el check-in rápido (con pasabordo en PDF) de una reserva |
| Cliente | Iniciar sesión, reservar, usar el carrito, pagar con tarjetas guardadas y billetera, cancelar con reembolso, hacer check-in identificado (con pasabordo en PDF) y cambiar de silla, escribir mensajes, usar el asistente virtual, ver vuelos recomendados y ver su correo semanal |
| Administrador | Completar su registro al primer ingreso, gestionar vuelos, promociones y fuerza mayor, publicar noticias y responder los mensajes de los clientes |
| Root | Crear administradores (con clave temporal por correo), listarlos, desactivarlos, reactivarlos y eliminarlos |
| Todos | Cierre automático de la sesión tras 30 minutos de inactividad, recuperación y cambio de contraseña y edición del perfil |

## En línea

- URL (frontend): https://aerolink-ak3.pages.dev
- Backend: https://aerolink-api-5689.onrender.com/api (estado en `/api/salud`).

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