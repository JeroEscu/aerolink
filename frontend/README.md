# Aerolink - frontend

Es una aplicación de una sola página hecha con **Angular 22** y **Angular Material 22** (Material 3), que consume la API REST del backend.

## En línea

- Aplicación: https://aerolink-ak3.pages.dev
- API que consume: https://aerolink-api-5689.onrender.com/api

La API gratuita de Render se duerme tras unos minutos sin uso. La primera petición después de un rato puede tardar en responder.

## Puesta en marcha

Desde `frontend/`:

```bash
npm install
npm start          # http://localhost:4200
```

## Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Servidor de desarrollo (`ng serve`, configuración de desarrollo) |
| `npm run build` | Compilación de producción en `dist/frontend/browser`; al terminar ejecuta `scripts/verificar-build.mjs` |
| `npm run watch` | Compilación continua en modo desarrollo |
| `npm test` | Pruebas unitarias con Vitest (`npm test -- --watch=false` para una sola pasada) |
| `npm run lint` | Análisis de estilo con ESLint y angular-eslint |

La integración continua (`.github/workflows/ci.yml`) ejecuta `ng lint`, las pruebas y la compilación en cada cambio.

## Configuración

Los valores de cada entorno están en `src/environments/`:

| Archivo | Cuándo se usa | `apiUrl` | `turnstileSiteKey` |
|---|---|---|---|
| `environment.development.ts` | `npm start` y `npm run watch` | `http://localhost:3000/api` | Clave de prueba de Turnstile |
| `environment.ts` | `npm run build` (producción) | URL del backend en Render | Clave pública real de Turnstile |

Ambas claves son públicas por diseño (la clave **secreta** de Turnstile vive solo en el backend). Si cambias la URL del backend o el sitio de Turnstile, actualiza `environment.ts`.

## Estructura

```
src/
├─ app/
│  ├─ core/           servicios y modelos que hablan con la API: sesión e inactividad,
│  │                  vuelos, reservas, carrito, billetera, pagos, check-in, noticias,
│  │                  mensajes, recomendaciones, chatbot, ubicaciones y navegación
│  ├─ compartido/     componentes reutilizables: campos de formulario, selector de ruta
│  │                  y de lugar de nacimiento, CAPTCHA Turnstile, insignias, avisos,
│  │                  diálogos, paginador, panel «Tu viaje», tarjetas de recomendación
│  ├─ layout/         barras superior e inferior, menú por rol y burbujas flotantes
│  │                  (mensajes y asistente)
│  ├─ features/       una carpeta por pantalla o flujo (ver la tabla de abajo)
│  ├─ app.routes.ts   rutas y guardas
│  └─ app.config.ts   configuración global
├─ environments/      claves y URL por entorno
├─ styles/            tema y estilos globales (tema, base, tipografía, formularios,
│                     vuelos, selector de tipo píldora)
└─ main.ts
public/               logotipo, favicon e imágenes estáticas
scripts/              verificar-build.mjs
```

Los componentes son independientes (sin módulos) y cada pantalla se carga de forma diferida con `loadComponent`, por lo que cada ruta se descarga solo cuando se visita.

## Pantallas y rutas

| Ruta | Quién entra | Pantalla |
|---|---|---|
| `/` | Todos | Inicio |
| `/vuelos`, `/vuelos/:codigo` | Todos | Búsqueda con filtros y ficha del vuelo |
| `/noticias` | Todos | Noticias y promociones |
| `/check-in` | Todos | Check-in rápido (código de reserva y documento) |
| `/iniciar-sesion`, `/registro`, `/recuperar-contrasena`, `/restablecer-contrasena` | Solo sin sesión | Acceso y recuperación, sin barra superior |
| `/completar-registro` | Administrador con registro pendiente | Registro completo del primer ingreso |
| `/perfil` | Cliente y administrador | Editar perfil |
| `/billetera`, `/billetera/registrar-tarjeta`, `/billetera/tarjetas/:id/recargar` | Cliente | Tarjetas, saldo y recargas |
| `/reservar/viajeros`, `/reservar/confirmar`, `/reservar/confirmada` | Cliente | Reserva de un vuelo |
| `/carrito`, `/carrito/viajeros`, `/carrito/confirmar` y los pasos de pago | Cliente | Carrito y compra de varios vuelos |
| `/mis-viajes`, `/mis-viajes/:id` | Cliente | Reservas y compras, detalle y cancelación |
| `/mis-viajes/:id/check-in` | Cliente | Check-in con sillas y pasabordo en PDF |
| `/mis-viajes/:id/solucion` | Cliente | Elegir la solución tras un vuelo cancelado por fuerza mayor |
| `/recomendaciones` | Cliente | Vuelos recomendados |
| `/admin/vuelos` y subrutas (`nuevo`, `:codigo/editar`, `:codigo/promociones`) | Administrador | Programar, editar, promocionar y cancelar vuelos |
| `/admin/mensajes`, `/admin/mensajes/:id` | Administrador | Bandeja y respuesta de mensajes |
| `/administradores`, `/cuenta` | Root | Gestión de administradores y cuenta propia |

Las rutas protegidas usan guardas (`rolGuard`, `sinSesionGuard`, `pendienteGuard` y otras) que redirigen según el rol y el estado de la sesión. La sesión se cierra sola tras 30 minutos de inactividad.

## Pruebas

```bash
npm test -- --watch=false   # una sola pasada
npm test                    # modo continuo mientras desarrollas
```

Las pruebas unitarias (Vitest con jsdom) viven junto a cada archivo, con la terminación `.spec.ts`.
