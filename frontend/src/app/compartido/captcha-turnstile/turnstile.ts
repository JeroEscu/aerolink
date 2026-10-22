/** Parte de la API de Turnstile que usa la aplicación. */
export interface OpcionesTurnstile {
  sitekey: string;
  language?: string;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'flexible' | 'compact';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

export interface ApiTurnstile {
  render(contenedor: HTMLElement, opciones: OpcionesTurnstile): string;
  reset(idWidget: string): void;
  remove(idWidget: string): void;
}

declare global {
  interface Window {
    turnstile?: ApiTurnstile;
  }
}
