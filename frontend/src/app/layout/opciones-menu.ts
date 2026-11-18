import { TipoUsuario } from '../core/modelos/usuario';
import {
  RUTA_ADMINISTRADORES,
  RUTA_BILLETERA,
  RUTA_BUSCAR_VUELOS,
  RUTA_CUENTA,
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
}

const BUSCAR: OpcionMenu = {
  etiqueta: 'Buscar vuelos',
  etiquetaMovil: 'Buscar',
  ruta: RUTA_BUSCAR_VUELOS,
  icono: 'search',
};
const NOTICIAS: OpcionMenu = {
  etiqueta: 'Noticias',
  etiquetaMovil: 'Noticias',
  ruta: RUTA_NOTICIAS,
  icono: 'notifications',
};
const BILLETERA: OpcionMenu = {
  etiqueta: 'Billetera',
  etiquetaMovil: 'Billetera',
  ruta: RUTA_BILLETERA,
  icono: 'account_balance_wallet',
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
      return [BUSCAR, NOTICIAS, BILLETERA, PERFIL];
    case 'ADMINISTRADOR':
      return [
        { etiqueta: 'Vuelos', etiquetaMovil: 'Vuelos', ruta: RUTA_VUELOS_ADMIN, icono: 'flight' },
        NOTICIAS,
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
      return [BUSCAR, NOTICIAS];
  }
}
