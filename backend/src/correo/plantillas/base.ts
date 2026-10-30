import { escaparHtml } from './escapar-html';

export interface ContenidoCorreo {
  titulo: string;
  /** Texto plano: cada elemento es un párrafo. Se escapa aquí. */
  parrafos: string[];
  /** Botón opcional con enlace (por ejemplo, restablecer contraseña). */
  enlace?: { texto: string; url: string };
  /** Enlace de texto bajo el botón (por ejemplo, administrar la suscripción). */
  enlaceSecundario?: { texto: string; url: string };
}

/**
 * Plantilla HTML común en español (título, contenido y pie «Aerolink»).
 * Recibe solo texto plano y escapa todo lo que inserta.
 */
export function plantillaBase(contenido: ContenidoCorreo): string {
  const parrafos = contenido.parrafos
    .map((p) => `<p style="margin:0 0 16px;">${escaparHtml(p)}</p>`)
    .join('');
  const enlace = contenido.enlace
    ? `<p style="margin:24px 0;"><a href="${escaparHtml(contenido.enlace.url)}" style="background:#0b2a4a;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:4px;">${escaparHtml(contenido.enlace.texto)}</a></p>`
    : '';
  const secundario = contenido.enlaceSecundario
    ? `<p style="margin:0 0 16px;font-size:14px;"><a href="${escaparHtml(contenido.enlaceSecundario.url)}" style="color:#0b2a4a;">${escaparHtml(contenido.enlaceSecundario.texto)}</a></p>`
    : '';
  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1b2733;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;padding:32px;border-radius:8px;">
<h1 style="margin:0 0 24px;font-size:22px;color:#0b2a4a;">${escaparHtml(contenido.titulo)}</h1>
${parrafos}${enlace}${secundario}
<hr style="border:none;border-top:1px solid #d9e0e6;margin:24px 0;">
<p style="margin:0;font-size:13px;color:#5b6b7a;">Aerolink</p>
</div>
</body>
</html>`;
}
