import { JwtService } from '@nestjs/jwt';

interface OpcionesToken {
  /** Secreto de firma; por defecto el de las pruebas (JWT_SECRET). */
  secreto?: string;
  /** Instante de vencimiento en segundos desde la época; por defecto, en 30 minutos. */
  exp?: number;
  /** Datos extra en el token (por ejemplo, un `tipo` falso para probar que se ignora). */
  extra?: Record<string, unknown>;
}

/** Firma un token como lo haría el backend, para las pruebas e2e. */
export function firmarToken(
  idUsuario: string,
  opciones: OpcionesToken = {},
): string {
  const ahora = Math.floor(Date.now() / 1000);
  return new JwtService().sign(
    {
      sub: idUsuario,
      ...opciones.extra,
      exp: opciones.exp ?? ahora + 1800,
    },
    { secret: opciones.secreto ?? process.env.JWT_SECRET },
  );
}
