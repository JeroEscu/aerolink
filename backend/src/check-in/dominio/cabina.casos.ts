/**
 * TABLA DE CASOS de la distribución de la cabina (SL5): número de silla
 * (`silla.numero`) ↔ etiqueta de fila y letra, y clase. Datos puros.
 */
export interface CasoCabina {
  tipo: 'NACIONAL' | 'INTERNACIONAL';
  numero: number;
  etiqueta: string;
  clase: 'PRIMERA' | 'ECONOMICA';
}

export const CASOS_CABINA: CasoCabina[] = [
  // Nacional: fila 1 solo A; filas 2 a 7 A C | D F; 8 a 27 A B C | D E F; 28 A B C | D F.
  { tipo: 'NACIONAL', numero: 1, etiqueta: '1A', clase: 'PRIMERA' },
  { tipo: 'NACIONAL', numero: 2, etiqueta: '2A', clase: 'PRIMERA' },
  { tipo: 'NACIONAL', numero: 3, etiqueta: '2C', clase: 'PRIMERA' },
  { tipo: 'NACIONAL', numero: 4, etiqueta: '2D', clase: 'PRIMERA' },
  { tipo: 'NACIONAL', numero: 5, etiqueta: '2F', clase: 'PRIMERA' },
  { tipo: 'NACIONAL', numero: 25, etiqueta: '7F', clase: 'PRIMERA' },
  { tipo: 'NACIONAL', numero: 26, etiqueta: '8A', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 31, etiqueta: '8F', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 32, etiqueta: '9A', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 145, etiqueta: '27F', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 146, etiqueta: '28A', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 147, etiqueta: '28B', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 148, etiqueta: '28C', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 149, etiqueta: '28D', clase: 'ECONOMICA' },
  { tipo: 'NACIONAL', numero: 150, etiqueta: '28F', clase: 'ECONOMICA' },
  // Internacional: filas 1 a 12 A | D G | K; 13 A | – | K; 14 a 35 A B C | D E G | H J K; 36 – | D G | –.
  { tipo: 'INTERNACIONAL', numero: 1, etiqueta: '1A', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 2, etiqueta: '1D', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 3, etiqueta: '1G', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 4, etiqueta: '1K', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 48, etiqueta: '12K', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 49, etiqueta: '13A', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 50, etiqueta: '13K', clase: 'PRIMERA' },
  { tipo: 'INTERNACIONAL', numero: 51, etiqueta: '14A', clase: 'ECONOMICA' },
  { tipo: 'INTERNACIONAL', numero: 54, etiqueta: '14D', clase: 'ECONOMICA' },
  { tipo: 'INTERNACIONAL', numero: 56, etiqueta: '14G', clase: 'ECONOMICA' },
  { tipo: 'INTERNACIONAL', numero: 59, etiqueta: '14K', clase: 'ECONOMICA' },
  { tipo: 'INTERNACIONAL', numero: 248, etiqueta: '35K', clase: 'ECONOMICA' },
  { tipo: 'INTERNACIONAL', numero: 249, etiqueta: '36D', clase: 'ECONOMICA' },
  { tipo: 'INTERNACIONAL', numero: 250, etiqueta: '36G', clase: 'ECONOMICA' },
];

/** Etiquetas que no existen: la tabla inversa devuelve `null`. */
export const ETIQUETAS_INEXISTENTES: {
  tipo: 'NACIONAL' | 'INTERNACIONAL';
  etiqueta: string;
}[] = [
  { tipo: 'NACIONAL', etiqueta: '1B' },
  { tipo: 'NACIONAL', etiqueta: '2B' },
  { tipo: 'NACIONAL', etiqueta: '28E' },
  { tipo: 'NACIONAL', etiqueta: '29A' },
  { tipo: 'NACIONAL', etiqueta: '0A' },
  { tipo: 'NACIONAL', etiqueta: '14G' },
  { tipo: 'INTERNACIONAL', etiqueta: '13D' },
  { tipo: 'INTERNACIONAL', etiqueta: '36A' },
  { tipo: 'INTERNACIONAL', etiqueta: '14F' },
  { tipo: 'INTERNACIONAL', etiqueta: '37A' },
  { tipo: 'INTERNACIONAL', etiqueta: '' },
  { tipo: 'INTERNACIONAL', etiqueta: 'A14' },
];
