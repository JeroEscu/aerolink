import type { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';

/** Los temas del texto libre (plan 025 §5.2). */
export type CodigoTema =
  | 'SALUDO'
  | 'MENU'
  | 'BUSCAR_VUELOS'
  | 'IDA_Y_VUELTA'
  | 'RESERVAR'
  | 'COMPRAR'
  | 'CARRITO'
  | 'PROMOCIONES'
  | 'PLAZOS'
  | 'PAGOS_TARJETA'
  | 'SALDO_RECARGAS'
  | 'GRACIAS'
  | 'CHECKIN'
  | 'CANCELACIONES';

export type TemaRespuesta = CodigoTema | 'BUSQUEDA' | 'FUERA_DE_ALCANCE';

export type PasoBusqueda = 'ORIGEN' | 'DESTINO' | 'FECHA';

/** Un trozo de texto; las negritas van así, nunca como HTML. */
export interface Parte {
  texto: string;
  negrita?: true;
}

export type Bloque =
  | { tipo: 'PARRAFO'; partes: Parte[] }
  | { tipo: 'LISTA'; titulo?: string; elementos: Parte[][] };

/** El servidor nunca manda URL: el navegador resuelve cada destino. */
export type DestinoEnlace =
  | 'BUSCAR_VUELOS'
  | 'PROMOCIONES'
  | 'CARRITO'
  | 'BILLETERA'
  | 'MIS_VIAJES'
  | 'CHECK_IN'
  | 'INICIAR_SESION'
  | 'REGISTRARSE';

/**
 * Criterios de «Ver todos en Buscar vuelos»: los mismos nombres y formatos
 * que los parámetros de `/vuelos`. Solo vienen los que la búsqueda usó; sin
 * fecha no hay `fechaDesde` ni `fechaHasta`, y `origen` y `destino` son
 * UUID de ciudad.
 */
export interface CriteriosVerTodos {
  origen?: string;
  destino?: string;
  /** `AAAA-MM-DD`. */
  fechaDesde?: string;
  /** `AAAA-MM-DD`. */
  fechaHasta?: string;
  /** `HH:mm`. */
  horaDesde?: string;
  /** `HH:mm`. */
  horaHasta?: string;
  precioMinimo?: number;
  precioMaximo?: number;
  clase?: 'ECONOMICA' | 'PRIMERA';
  tipo?: 'NACIONAL' | 'INTERNACIONAL';
  duracionMaxima?: number;
  codigo?: number;
  orden?: 'PRECIO_ASC';
}

export type Accion =
  | { tipo: 'VOLVER_AL_MENU' }
  | { tipo: 'MENU' }
  | { tipo: 'ENLACE'; destino: DestinoEnlace }
  | { tipo: 'BUSCAR_DE_NUEVO' }
  | { tipo: 'OMITIR_FECHA' }
  | { tipo: 'VER_TODOS'; criterios: CriteriosVerTodos };

export interface CiudadRespuesta {
  id: string;
  nombre: string;
}

/** Valor del contexto de la búsqueda guiada cuando se elige «Cualquier ciudad». */
export const CUALQUIERA = 'CUALQUIERA';

/** Cómo se ve «Cualquier ciudad» en el contexto y en la conversación. */
export const CUALQUIER_CIUDAD: CiudadRespuesta = {
  id: CUALQUIERA,
  nombre: 'Cualquier ciudad',
};

/** Paso de la búsqueda guiada que el navegador guarda y devuelve (CB4); `null` = terminó o se abandonó. */
export interface BusquedaRespuesta {
  paso: PasoBusqueda;
  origen?: CiudadRespuesta;
  destino?: CiudadRespuesta;
}

export interface VueloChatbotDto {
  codigo: number;
  tipo: 'NACIONAL' | 'INTERNACIONAL';
  origen: string;
  destino: string;
  salida: HoraVuelo;
  /** Precio final de económica si tiene cupo; si no, el de primera. */
  precioDesde: number;
}

/** Respuesta de POST /api/chatbot/mensajes. */
export class RespuestaChatbotDto {
  tema: TemaRespuesta;
  bloques: Bloque[];
  /** En el orden en que se pintan. */
  acciones: Accion[];
  busqueda: BusquedaRespuesta | null;
  /** Vacío salvo en los resultados; máximo 5. */
  vuelos: VueloChatbotDto[];
}
