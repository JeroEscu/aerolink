import { CriteriosVerTodos } from '../modelos/chatbot';

/**
 * Parámetros de `/vuelos` para «Ver todos en Buscar vuelos». Solo van las claves presentes, con los
 * números como texto; los nombres y valores son los que lee la pantalla de búsqueda.
 */
export function parametrosVerTodos(criterios: CriteriosVerTodos): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const [clave, valor] of Object.entries(criterios)) {
    if (valor !== undefined && valor !== null && valor !== '') {
      salida[clave] = String(valor);
    }
  }
  return salida;
}
