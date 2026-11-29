export const RUTA_INICIO = '/';
export const RUTA_INICIAR_SESION = '/iniciar-sesion';
export const RUTA_REGISTRO = '/registro';
export const RUTA_RECUPERAR_CONTRASENA = '/recuperar-contrasena';
export const RUTA_RESTABLECER_CONTRASENA = '/restablecer-contrasena';
export const RUTA_BUSCAR_VUELOS = '/vuelos';
export const RUTA_NOTICIAS = '/noticias';
/** Abre el panel de mensajes del cliente y vuelve al inicio (HU-28; enlace del correo de respuesta). */
export const RUTA_MENSAJES = '/mensajes';
/** Billetera del cliente (HU-20 a HU-22). */
export const RUTA_BILLETERA = '/billetera';
export const RUTA_REGISTRAR_TARJETA = '/billetera/registrar-tarjeta';
/** Recarga de una tarjeta (HU-21). */
export const rutaRecargar = (idTarjeta: string): string =>
  `/billetera/tarjetas/${idTarjeta}/recargar`;
/** Mis viajes (pestaña Reservas) y el detalle de una reserva (HU-15). */
export const RUTA_MIS_VIAJES = '/mis-viajes';
export const rutaDetalleReserva = (id: string): string => `/mis-viajes/${id}`;
/** Página para elegir la solución de una compra de un vuelo cancelado por fuerza mayor (HU-12). */
export const rutaSolucionReserva = (id: string): string => `/mis-viajes/${id}/solucion`;
/** Check-in rápido (público, HU-23) y check-in identificado de una compra (desde «Mis viajes»). */
export const RUTA_CHECK_IN = '/check-in';
export const rutaCheckInCompra = (id: string): string => `/mis-viajes/${id}/check-in`;
/** Recorrido de reserva: viajeros, paso final y reserva confirmada (HU-15). */
export const RUTA_RESERVAR_VIAJEROS = '/reservar/viajeros';
export const RUTA_RESERVAR_CONFIRMAR = '/reservar/confirmar';
export const RUTA_RESERVA_CONFIRMADA = '/reservar/confirmada';
/** Carrito (HU-17): lista, viajeros por vuelo y paso final. */
export const RUTA_CARRITO = '/carrito';
export const RUTA_CARRITO_VIAJEROS = '/carrito/viajeros';
export const RUTA_CARRITO_CONFIRMAR = '/carrito/confirmar';
/** Pago (HU-17) y compra confirmada. */
export const RUTA_PAGO = '/pago';
export const RUTA_COMPRA_CONFIRMADA = '/pago/confirmada';
// Las crea la feature 004; mientras no existan, el comodín lleva a RUTA_INICIO.
export const RUTA_ADMINISTRADORES = '/administradores';
export const RUTA_COMPLETAR_REGISTRO = '/completar-registro';
export const RUTA_PERFIL = '/perfil';
export const RUTA_CUENTA = '/cuenta';
export const RUTA_VUELOS_ADMIN = '/admin/vuelos';
export const RUTA_PROGRAMAR_VUELO = '/admin/vuelos/nuevo';
/** Ficha pública de un vuelo. */
export const rutaFichaVuelo = (codigo: number): string => `/vuelos/${codigo}`;
/** Edición de un vuelo. */
export const rutaEditarVuelo = (codigo: number): string => `/admin/vuelos/${codigo}/editar`;
/** Promociones de un vuelo (HU-13). */
export const rutaPromocionesVuelo = (codigo: number): string =>
  `/admin/vuelos/${codigo}/promociones`;
/** Bandeja de mensajes del administrador y un mensaje abierto (HU-29). */
export const RUTA_MENSAJES_ADMIN = '/admin/mensajes';
export const rutaMensajeAdmin = (id: string): string => `/admin/mensajes/${id}`;
/** Recomendaciones de vuelos del cliente (HU-27). */
export const RUTA_RECOMENDACIONES = '/recomendaciones';
