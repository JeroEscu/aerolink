import { Routes } from '@angular/router';
import { abrirMensajesGuard } from './core/mensajes/abrir-mensajes.guard';
import { pendienteGuard } from './core/sesion/pendiente.guard';
import { rolGuard } from './core/sesion/rol.guard';
import { sinSesionGuard } from './core/sesion/sin-sesion.guard';
import { recomendacionesGuard } from './features/recomendaciones/recomendaciones.guard';

export const routes: Routes = [
  {
    path: '',
    title: 'Aerolink',
    loadComponent: () => import('./features/inicio/inicio').then((m) => m.Inicio),
  },
  // Pantallas de acceso: solo sin sesión y sin barra superior.
  {
    path: 'iniciar-sesion',
    title: 'Iniciar sesión · Aerolink',
    canActivate: [sinSesionGuard],
    data: { sinBarra: true },
    loadComponent: () =>
      import('./features/iniciar-sesion/iniciar-sesion').then((m) => m.IniciarSesion),
  },
  {
    path: 'registro',
    title: 'Crear cuenta · Aerolink',
    canActivate: [sinSesionGuard],
    data: { sinBarra: true },
    loadComponent: () => import('./features/registro/registro').then((m) => m.Registro),
  },
  {
    path: 'recuperar-contrasena',
    title: 'Recuperar contraseña · Aerolink',
    canActivate: [sinSesionGuard],
    data: { sinBarra: true },
    loadComponent: () =>
      import('./features/recuperar-contrasena/recuperar-contrasena').then(
        (m) => m.RecuperarContrasena,
      ),
  },
  {
    path: 'restablecer-contrasena',
    title: 'Restablecer contraseña · Aerolink',
    canActivate: [sinSesionGuard],
    data: { sinBarra: true },
    loadComponent: () =>
      import('./features/restablecer-contrasena/restablecer-contrasena').then(
        (m) => m.RestablecerContrasena,
      ),
  },
  {
    path: 'completar-registro',
    title: 'Completa tu registro · Aerolink',
    canActivate: [pendienteGuard],
    loadComponent: () =>
      import('./features/completar-registro/completar-registro').then((m) => m.CompletarRegistro),
  },
  {
    path: 'perfil',
    title: 'Editar perfil · Aerolink',
    canActivate: [rolGuard('CLIENTE', 'ADMINISTRADOR')],
    loadComponent: () => import('./features/perfil/perfil').then((m) => m.Perfil),
  },
  {
    path: 'cuenta',
    title: 'Mi cuenta · Aerolink',
    canActivate: [rolGuard('ROOT')],
    loadComponent: () => import('./features/cuenta/cuenta').then((m) => m.Cuenta),
  },
  {
    path: 'administradores',
    title: 'Administradores · Aerolink',
    canActivate: [rolGuard('ROOT')],
    loadComponent: () =>
      import('./features/administradores/administradores').then((m) => m.Administradores),
  },
  {
    path: 'admin/vuelos',
    title: 'Vuelos · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/vuelos-admin/lista-vuelos/lista-vuelos').then((m) => m.ListaVuelos),
  },
  {
    path: 'admin/vuelos/nuevo',
    title: 'Programar vuelo · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/vuelos-admin/programar-vuelo/programar-vuelo').then(
        (m) => m.ProgramarVuelo,
      ),
  },
  {
    path: 'admin/vuelos/:codigo/editar',
    title: 'Editar vuelo · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/vuelos-admin/editar-vuelo/editar-vuelo').then((m) => m.EditarVuelo),
  },
  {
    path: 'admin/vuelos/:codigo/promociones',
    title: 'Promociones del vuelo · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/vuelos-admin/promociones-vuelo/promociones-vuelo').then(
        (m) => m.PaginaPromociones,
      ),
  },
  {
    path: 'admin/mensajes',
    title: 'Mensajes · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/mensajes-admin/bandeja-mensajes').then((m) => m.BandejaMensajes),
  },
  {
    path: 'admin/mensajes/:id',
    title: 'Mensaje · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/mensajes-admin/mensaje-abierto').then((m) => m.MensajeAbiertoPagina),
  },
  {
    path: 'vuelos',
    title: 'Buscar vuelos · Aerolink',
    loadComponent: () =>
      import('./features/busqueda-vuelos/busqueda-vuelos').then((m) => m.BusquedaVuelos),
  },
  {
    path: 'vuelos/:codigo',
    title: 'Vuelo · Aerolink',
    loadComponent: () => import('./features/ficha-vuelo/ficha-vuelo').then((m) => m.FichaVuelo),
  },
  {
    path: 'noticias',
    title: 'Noticias · Aerolink',
    loadComponent: () => import('./features/noticias/noticias').then((m) => m.Noticias),
  },
  {
    // Solo cliente; sin sesión lleva al inicio, no a iniciar sesión (P10b).
    path: 'recomendaciones',
    title: 'Recomendaciones · Aerolink',
    canActivate: [recomendacionesGuard],
    loadComponent: () =>
      import('./features/recomendaciones/recomendaciones').then((m) => m.PaginaRecomendaciones),
  },
  {
    // Enlace del correo de respuesta: abre el panel de mensajes y redirige al inicio (clarificación 9.3).
    path: 'mensajes',
    canActivate: [abrirMensajesGuard],
    children: [],
  },
  {
    // Check-in rápido: público, con o sin sesión (CK12); administrador y root no lo ven en el menú.
    path: 'check-in',
    title: 'Check-in · Aerolink',
    loadComponent: () =>
      import('./features/check-in/check-in-rapido/check-in-rapido').then((m) => m.CheckInRapido),
  },
  {
    path: 'billetera',
    title: 'Billetera · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () => import('./features/billetera/billetera').then((m) => m.PaginaBilletera),
  },
  {
    path: 'billetera/registrar-tarjeta',
    title: 'Registrar tarjeta · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/billetera/registrar-tarjeta/registrar-tarjeta').then(
        (m) => m.RegistrarTarjeta,
      ),
  },
  {
    path: 'billetera/tarjetas/:id/recargar',
    title: 'Recargar tarjeta · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/billetera/recargar-tarjeta/recargar-tarjeta').then(
        (m) => m.RecargarTarjeta,
      ),
  },
  {
    path: 'reservar/viajeros',
    title: 'Viajeros · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/reservar/viajeros-reserva/viajeros-reserva').then(
        (m) => m.ViajerosReserva,
      ),
  },
  {
    path: 'reservar/confirmar',
    title: 'Confirma tu viaje · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/reservar/confirmar-reserva/confirmar-reserva').then(
        (m) => m.ConfirmarReserva,
      ),
  },
  {
    path: 'reservar/confirmada',
    title: 'Reserva confirmada · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/reservar/reserva-confirmada/reserva-confirmada').then(
        (m) => m.ReservaConfirmada,
      ),
  },
  {
    path: 'mis-viajes',
    title: 'Mis viajes · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () => import('./features/mis-viajes/mis-viajes').then((m) => m.MisViajes),
  },
  {
    path: 'mis-viajes/:id/solucion',
    title: 'Elegir la solución · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/mis-viajes/solucion/solucion-fuerza-mayor').then(
        (m) => m.SolucionFuerzaMayor,
      ),
  },
  {
    path: 'mis-viajes/:id/check-in',
    title: 'Check-in · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/check-in/check-in-identificado/check-in-identificado').then(
        (m) => m.CheckInIdentificado,
      ),
  },
  {
    path: 'mis-viajes/:id',
    title: 'Detalle de la reserva · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/mis-viajes/detalle-reserva/detalle-reserva').then((m) => m.DetalleReserva),
  },
  {
    path: 'carrito',
    title: 'Carrito · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () => import('./features/carrito/carrito').then((m) => m.Carrito),
  },
  {
    path: 'carrito/viajeros',
    title: 'Viajeros del carrito · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/carrito/viajeros-carrito/viajeros-carrito').then((m) => m.ViajerosCarrito),
  },
  {
    path: 'carrito/confirmar',
    title: 'Confirma tus vuelos · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/carrito/confirmar-carrito/confirmar-carrito').then(
        (m) => m.ConfirmarCarrito,
      ),
  },
  {
    path: 'pago',
    title: 'Pagar · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () => import('./features/pago/pago').then((m) => m.Pago),
  },
  {
    path: 'pago/confirmada',
    title: 'Compra confirmada · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/pago/compra-confirmada/compra-confirmada').then((m) => m.CompraConfirmada),
  },
  { path: '**', redirectTo: '' },
];
