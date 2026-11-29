import type { CodigoTema } from '../dto/respuesta-chatbot.dto';

export type ResultadoInterpretacion = CodigoTema | 'FUERA_DE_ALCANCE';

/**
 * Interfaz única de interpretación (CB1): hoy la implementan las reglas de
 * `temas.ts`; mañana podría implementarla un modelo de lenguaje sin tocar el
 * servicio. Recibe el texto ya normalizado con `normalizarTexto`.
 */
export interface Interpretador {
  interpretar(textoNormalizado: string): ResultadoInterpretacion;
}

/** Token de inyección del intérprete activo. */
export const INTERPRETADOR = Symbol('INTERPRETADOR');
