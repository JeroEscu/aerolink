import { TipoUsuario } from '../core/modelos/usuario';
import {
  RUTA_ADMINISTRADORES,
  RUTA_BILLETERA,
  RUTA_BUSCAR_VUELOS,
  RUTA_CARRITO,
  RUTA_CHECK_IN,
  RUTA_CUENTA,
  RUTA_MENSAJES_ADMIN,
  RUTA_MIS_VIAJES,
  RUTA_NOTICIAS,
  RUTA_PERFIL,
  RUTA_VUELOS_ADMIN,
} from '../core/rutas';

export interface OpcionMenu {
  /** Texto de la barra de escritorio */
  etiqueta: string;
  /** Texto de la barra inferior (móvil) */
  etiquetaMovil: string;
  ruta: string;
  /** Nombre del símbolo de Material Symbols */
  icono: string;
  /** El perfil de escritorio es el chip de la derecha: solo va en la barra inferior */
  soloMovil?: boolean;
  /**
   * Rutas que mantienen resaltada esta opción aunque no sean la suya: el recorrido de reserva
   * (viajeros, paso final y confirmación) mantiene activa «Buscar vuelos» (DESIGN.md §7.3).
   */
  rutasAfines?: string[];
  /** Solo va en la barra superior (en móvil, el carrito sale de la barra inferior: `AP3-V1`) */
  soloBarraSuperior?: boolean;
  /** Contador junto a la opción: vuelos del carrito (cliente) o mensajes pendientes (administrador) */
  contador?: 'carrito' | 'mensajes';
}

/**
 * ¿La URL está dentro de alguna de las rutas afines de la opción? Una ruta afín puede traer un
 * parámetro (`/pago?origen=carrito`): entonces la URL debe llevarlo.
 */
export function esRutaAfin(opcion: OpcionMenu, url: string): boolean {
  const [ruta, consulta = ''] = url.split('#')[0].split('?');
  return (opcion.rutasAfines ?? []).some((afin) => {
    const [rutaAfin, parametro] = afin.split('?');
    const coincideRuta = ruta === rutaAfin || ruta.startsWith(rutaAfin + '/');
    if (!coincideRuta) {
      return false;
    }
    return parametro === undefined || consulta.split('&').some((q) => q.startsWith(parametro));
  });
}

const BUSCAR: OpcionMenu = {
  etiqueta: 'Buscar vuelos',
  etiquetaMovil: 'Buscar',
  ruta: RUTA_BUSCAR_VUELOS,
  icono: 'search',
  // El recorrido de reserva y el pago directo (desde el resumen) mantienen «Buscar vuelos».
  rutasAfines: ['/reservar', '/pago?ida='],
};
const NOTICIAS: OpcionMenu = {
  etiqueta: 'Noticias',
  etiquetaMovil: 'Noticias',
  ruta: RUTA_NOTICIAS,
  icono: 'notifications',
};
/** Visitante: va también en la barra inferior (`AP4-V1`). */
const CHECK_IN: OpcionMenu = {
  etiqueta: 'Check-in',
  etiquetaMovil: 'Check-in',
  ruta: RUTA_CHECK_IN,
  icono: 'airplane_ticket',
};
/** Cliente: en móvil sale de la barra inferior y va arriba, junto al carrito (`AP4-V1`). */
const CHECK_IN_CLIENTE: OpcionMenu = { ...CHECK_IN, soloBarraSuperior: true };
const MIS_VIAJES: OpcionMenu = {
  etiqueta: 'Mis viajes',
  etiquetaMovil: 'Viajes',
  ruta: RUTA_MIS_VIAJES,
  icono: 'luggage',
  // El pago de una reserva (desde «Mis viajes» o «Pagar ahora») mantiene activa «Mis viajes».
  rutasAfines: ['/pago?reservas='],
};
const BILLETERA: OpcionMenu = {
  etiqueta: 'Billetera',
  etiquetaMovil: 'Billetera',
  ruta: RUTA_BILLETERA,
  icono: 'account_balance_wallet',
};
/** Va de último en escritorio, a la derecha de «Billetera» (P1, decisión de la 018). */
const CARRITO: OpcionMenu = {
  etiqueta: 'Carrito',
  etiquetaMovil: 'Carrito',
  ruta: RUTA_CARRITO,
  icono: 'shopping_cart',
  // El recorrido del carrito y el pago desde el carrito mantienen activa «Carrito».
  rutasAfines: ['/pago?origen=carrito'],
  soloBarraSuperior: true,
  contador: 'carrito',
};
/** Administrador: después de «Noticias», con el contador de pendientes (`AP4-V1`). */
const MENSAJES_ADMIN: OpcionMenu = {
  etiqueta: 'Mensajes',
  etiquetaMovil: 'Mensajes',
  ruta: RUTA_MENSAJES_ADMIN,
  icono: 'forum',
  contador: 'mensajes',
};
const PERFIL: OpcionMenu = {
  etiqueta: 'Perfil',
  etiquetaMovil: 'Perfil',
  ruta: RUTA_PERFIL,
  icono: 'person',
  soloMovil: true,
};

/**
 * Opciones de navegación por rol (`AP-V4`). El administrador pendiente no tiene ninguna: solo
 * «Cerrar sesión». Root no ve «Vuelos». Las dos barras (superior e inferior) usan esta lista.
 */
export function opcionesDeMenu(rol: TipoUsuario | null, pendiente: boolean): OpcionMenu[] {
  if (pendiente) {
    return [];
  }
  switch (rol) {
    case 'CLIENTE':
      return [BUSCAR, NOTICIAS, CHECK_IN_CLIENTE, MIS_VIAJES, BILLETERA, CARRITO, PERFIL];
    case 'ADMINISTRADOR':
      return [
        { etiqueta: 'Vuelos', etiquetaMovil: 'Vuelos', ruta: RUTA_VUELOS_ADMIN, icono: 'flight' },
        NOTICIAS,
        MENSAJES_ADMIN,
        PERFIL,
      ];
    case 'ROOT':
      return [
        {
          etiqueta: 'Administradores',
          etiquetaMovil: 'Administradores',
          ruta: RUTA_ADMINISTRADORES,
          icono: 'groups',
        },
        BUSCAR,
        NOTICIAS,
        {
          etiqueta: 'Mi cuenta',
          etiquetaMovil: 'Mi cuenta',
          ruta: RUTA_CUENTA,
          icono: 'person',
          soloMovil: true,
        },
      ];
    default:
      return [BUSCAR, NOTICIAS, CHECK_IN];
  }
}
