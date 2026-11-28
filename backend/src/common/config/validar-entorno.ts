type Entorno = Record<string, unknown>;

const SIEMPRE_OBLIGATORIAS = [
  'PORT',
  'FRONTEND_URL',
  'BACKEND_URL',
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'DB_SSL',
  'JWT_SECRET',
  'JWT_EXPIRES_IN_SECONDS',
  'TURNSTILE_SECRET_KEY',
  'ROOT_USUARIO',
  'ROOT_PASSWORD_INICIAL',
  'ROOT_CORREO',
  'MAIL_MODE',
  'STORAGE_MODE',
] as const;

const SOLO_CON_BREVO = [
  'BREVO_API_KEY',
  'BREVO_SENDER_EMAIL',
  'BREVO_SENDER_NAME',
] as const;

const SOLO_CON_SUPABASE = [
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_BUCKET_PERFILES',
  'SUPABASE_BUCKET_VUELOS',
] as const;

const NUMERICAS = ['PORT', 'DB_PORT', 'JWT_EXPIRES_IN_SECONDS'] as const;

/** Máximo de proxies de confianza que acepta `TRUST_PROXY` (SEG-10). */
const MAX_PROXIES_DE_CONFIANZA = 10;

/**
 * Proxies de confianza para `trust proxy` (SEG-10, CFG-1): entero de 0 a 10.
 * Vacía o ausente = 0 (no se confía en ninguno). Devuelve `null` si no es válida.
 */
export function proxiesDeConfianza(valor: unknown): number | null {
  if (valor === undefined || valor === null) {
    return 0;
  }
  if (typeof valor !== 'string' && typeof valor !== 'number') {
    return null;
  }
  const texto = String(valor).trim();
  if (texto === '') {
    return 0;
  }
  if (!/^(0|[1-9]\d?)$/.test(texto)) {
    return null;
  }
  const n = Number(texto);
  return n <= MAX_PROXIES_DE_CONFIANZA ? n : null;
}

function tieneValor(entorno: Entorno, nombre: string): boolean {
  const valor = entorno[nombre];
  return typeof valor === 'string' && valor.trim() !== '';
}

function exigir(entorno: Entorno, nombres: readonly string[]): void {
  for (const nombre of nombres) {
    if (!tieneValor(entorno, nombre)) {
      throw new Error(`Falta la variable de entorno ${nombre}`);
    }
  }
}

function exigirUnoDe(
  entorno: Entorno,
  nombre: string,
  permitidos: readonly string[],
): void {
  if (!permitidos.includes(String(entorno[nombre]))) {
    throw new Error(`${nombre} debe ser ${permitidos.join(', ')}`);
  }
}

/**
 * Valida las variables de entorno al arrancar. Lanza un Error con un
 * mensaje en español que nombra la variable; nunca incluye su valor.
 */
export function validarEntorno(entorno: Entorno): Entorno {
  exigir(entorno, SIEMPRE_OBLIGATORIAS);

  for (const nombre of NUMERICAS) {
    if (!/^[1-9]\d*$/.test(String(entorno[nombre]).trim())) {
      throw new Error(`${nombre} debe ser un número entero positivo`);
    }
  }

  exigirUnoDe(entorno, 'DB_SSL', ['true', 'false']);
  exigirUnoDe(entorno, 'MAIL_MODE', ['consola', 'memoria', 'brevo']);
  exigirUnoDe(entorno, 'STORAGE_MODE', ['local', 'supabase']);

  if (
    entorno.NODE_ENV === 'production' &&
    (entorno.MAIL_MODE === 'consola' || entorno.MAIL_MODE === 'memoria')
  ) {
    throw new Error(
      'MAIL_MODE no puede ser consola ni memoria con NODE_ENV=production; usa brevo',
    );
  }

  if (proxiesDeConfianza(entorno.TRUST_PROXY) === null) {
    throw new Error(
      `TRUST_PROXY debe ser un número entero de 0 a ${MAX_PROXIES_DE_CONFIANZA}`,
    );
  }

  if (entorno.MAIL_MODE === 'brevo') {
    exigir(entorno, SOLO_CON_BREVO);
  }
  if (entorno.STORAGE_MODE === 'supabase') {
    exigir(entorno, SOLO_CON_SUPABASE);
  }

  return entorno;
}
