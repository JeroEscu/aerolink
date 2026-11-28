import { TipoNoticia } from '../../core/modelos/noticia';

/** Valor del filtro en la URL (`?tipo=`), en español (D4). Sin valor = Todas (null). */
export type FiltroNoticias = 'vuelos' | 'promociones' | 'avisos';

export interface OpcionFiltro {
  /** Valor del toggle: el de la URL, o 'todas' */
  valor: FiltroNoticias | 'todas';
  texto: string;
}

export const OPCIONES_FILTRO: OpcionFiltro[] = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'vuelos', texto: 'Nuevos vuelos' },
  { valor: 'promociones', texto: 'Promociones' },
  { valor: 'avisos', texto: 'Avisos' },
];

const A_API: Record<FiltroNoticias, TipoNoticia> = {
  vuelos: 'VUELO',
  promociones: 'PROMOCION',
  avisos: 'CANCELACION',
};

/** Valor de la URL a filtro; ausente o desconocido es Todas (null). */
export function filtroDeUrl(valor: string | null): FiltroNoticias | null {
  return valor !== null && Object.prototype.hasOwnProperty.call(A_API, valor)
    ? (valor as FiltroNoticias)
    : null;
}

/** Filtro a tipo de la API; null (Todas) no envía `tipo`. */
export function tipoDeFiltro(filtro: FiltroNoticias | null): TipoNoticia | null {
  return filtro === null ? null : A_API[filtro];
}

export interface VacioNoticias {
  icono: string;
  titulo: string;
  texto: string;
}

const VACIOS: Record<FiltroNoticias, VacioNoticias> = {
  vuelos: {
    icono: 'flight',
    titulo: 'No hay nuevos vuelos por ahora',
    texto: 'Cuando haya un vuelo nuevo, lo verás aquí. Mientras tanto, revisa todas las noticias.',
  },
  promociones: {
    icono: 'sell',
    titulo: 'No hay promociones por ahora',
    texto:
      'Cuando haya una promoción vigente, la verás aquí. Mientras tanto, revisa todas las noticias.',
  },
  avisos: {
    icono: 'block',
    titulo: 'No hay avisos por ahora',
    texto: 'Cuando haya un aviso, lo verás aquí. Mientras tanto, revisa todas las noticias.',
  },
};

/** Textos del vacío de un tipo (HU25-V4). */
export function vacioDeFiltro(filtro: FiltroNoticias): VacioNoticias {
  return VACIOS[filtro];
}
