export const RUTA_INICIO = '/';
export const RUTA_INICIAR_SESION = '/iniciar-sesion';
export const RUTA_REGISTRO = '/registro';
export const RUTA_RECUPERAR_CONTRASENA = '/recuperar-contrasena';
export const RUTA_RESTABLECER_CONTRASENA = '/restablecer-contrasena';
export const RUTA_INICIO_CLIENTE = '/cliente';
export const RUTA_PANEL_ADMINISTRADOR = '/panel-administrador';
// Las crea la feature 004; mientras no existan, el comodín lleva a RUTA_INICIO.
export const RUTA_ADMINISTRADORES = '/administradores';
export const RUTA_COMPLETAR_REGISTRO = '/completar-registro';
export const RUTA_PERFIL = '/perfil';
export const RUTA_CUENTA = '/cuenta';
export const RUTA_VUELOS_ADMIN = '/admin/vuelos';
export const RUTA_PROGRAMAR_VUELO = '/admin/vuelos/nuevo';
/** Ficha pública de un vuelo (la crea la parte 3 de la feature 007). */
export const rutaFichaVuelo = (codigo: number): string => `/vuelos/${codigo}`;
