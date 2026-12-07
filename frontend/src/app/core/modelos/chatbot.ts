import { HoraVuelo, TipoVuelo } from './vuelo';

/** Botones del menú del asistente (plan 025 §4.1). */
export type BotonChatbot =
  'BUSCAR_VUELOS' | 'RESERVAR_Y_COMPRAR' | 'PROMOCIONES' | 'PLAZOS' | 'PAGOS';

export type PasoBusqueda = 'ORIGEN' | 'DESTINO' | 'FECHA';

/** Contexto que se envía: los pasos con las ciudades como UUID o `CUALQUIERA` (el backend responde 400 si no). */
export interface ContextoBusqueda {
  paso: PasoBusqueda;
  origen?: string;
  destino?: string;
}

/** Cuerpo de `POST /api/chatbot/mensajes`: exactamente uno entre `boton`, `texto` y `omitirFecha`. */
export interface PeticionChatbot {
  boton?: BotonChatbot;
  texto?: string;
  omitirFecha?: true;
  busqueda?: ContextoBusqueda;
}

/** Un trozo de texto; las negritas llegan así, nunca como HTML. */
export interface ParteChatbot {
  texto: string;
  negrita?: true;
}

export type BloqueChatbot =
  | { tipo: 'PARRAFO'; partes: ParteChatbot[] }
  | { tipo: 'LISTA'; titulo?: string; elementos: ParteChatbot[][] };

/** El servidor nunca manda URL: cada destino se resuelve en el navegador. */
export type DestinoEnlace =
  | 'BUSCAR_VUELOS'
  | 'PROMOCIONES'
  | 'CARRITO'
  | 'BILLETERA'
  | 'MIS_VIAJES'
  | 'CHECK_IN'
  | 'INICIAR_SESION'
  | 'REGISTRARSE';

/** Criterios de «Ver todos»: solo las claves usadas, con los nombres de la pantalla de búsqueda. */
export interface CriteriosVerTodos {
  origen?: string;
  destino?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  horaDesde?: string;
  horaHasta?: string;
  precioMinimo?: number;
  precioMaximo?: number;
  clase?: 'ECONOMICA' | 'PRIMERA';
  tipo?: 'NACIONAL' | 'INTERNACIONAL';
  duracionMaxima?: number;
  codigo?: number;
  orden?: 'PRECIO_ASC';
}

export type AccionChatbot =
  | { tipo: 'VOLVER_AL_MENU' }
  | { tipo: 'VER_TODOS'; criterios: CriteriosVerTodos }
  | { tipo: 'MENU' }
  | { tipo: 'ENLACE'; destino: DestinoEnlace }
  | { tipo: 'BUSCAR_DE_NUEVO' }
  | { tipo: 'OMITIR_FECHA' };

/** Valor del contexto (y `id` de la ciudad) cuando se elige «Cualquier ciudad». */
export const CUALQUIERA = 'CUALQUIERA';

export interface CiudadChatbot {
  id: string;
  nombre: string;
}

/** Paso de la búsqueda que devuelve el backend (con las ciudades como objetos); `null` = terminó. */
export interface BusquedaChatbot {
  paso: PasoBusqueda;
  origen?: CiudadChatbot;
  destino?: CiudadChatbot;
}

export interface VueloChatbot {
  codigo: number;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  precioDesde: number;
}

/** Respuesta de `POST /api/chatbot/mensajes`. */
export interface RespuestaChatbot {
  tema: string;
  bloques: BloqueChatbot[];
  acciones: AccionChatbot[];
  busqueda: BusquedaChatbot | null;
  vuelos: VueloChatbot[];
}

/** Lo que dice el asistente en la conversación: bloques, acciones y, en los resultados, vuelos. */
export interface ContenidoBot {
  bloques: BloqueChatbot[];
  acciones: AccionChatbot[];
  vuelos: VueloChatbot[];
}

export type MensajeConversacion =
  { id: number; autor: 'usuario'; texto: string } | ({ id: number; autor: 'bot' } & ContenidoBot);
