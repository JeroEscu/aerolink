import { Routes } from '@angular/router';
import { pendienteGuard } from './core/sesion/pendiente.guard';
import { rolGuard } from './core/sesion/rol.guard';
import { sinSesionGuard } from './core/sesion/sin-sesion.guard';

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
    path: 'cliente',
    title: 'Inicio del cliente · Aerolink',
    canActivate: [rolGuard('CLIENTE')],
    loadComponent: () =>
      import('./features/inicio-cliente/inicio-cliente').then((m) => m.InicioCliente),
  },
  {
    path: 'completar-registro',
    title: 'Completa tu registro · Aerolink',
    canActivate: [pendienteGuard],
    loadComponent: () =>
      import('./features/completar-registro/completar-registro').then((m) => m.CompletarRegistro),
  },
  {
    path: 'panel-administrador',
    title: 'Panel del administrador · Aerolink',
    canActivate: [rolGuard('ADMINISTRADOR')],
    loadComponent: () =>
      import('./features/panel-administrador/panel-administrador').then(
        (m) => m.PanelAdministrador,
      ),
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
  { path: '**', redirectTo: '' },
];
