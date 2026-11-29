import type { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';

/** Los 12 temas del texto libre (plan 025 §5.2). */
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
  | 'GRACIAS';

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
  | 'INICIAR_SESION'
  | 'REGISTRARSE';

export type Accion =
  | { tipo: 'VOLVER_AL_MENU' }
  | { tipo: 'MENU' }
  | { tipo: 'ENLACE'; destino: DestinoEnlace }
  | { tipo: 'BUSCAR_DE_NUEVO' }
  | { tipo: 'OMITIR_FECHA' };

export interface CiudadRespuesta {
  id: string;
  nombre: string;
}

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
