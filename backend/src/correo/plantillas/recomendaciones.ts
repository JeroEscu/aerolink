import { Clase } from '../../common/enums/clase.enum';
import { formatearPesos } from '../../noticias/plantillas-noticia';
import { escaparHtml } from './escapar-html';

export interface VueloCorreoRecomendaciones {
  origen: string;
  destino: string;
  /** Texto de la salida con zona, por ejemplo «Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5». */
  salida: string;
  claseDesde: Clase;
  costoDesde: number;
  promocion: number | null;
  precioDesde: number;
  /** `FRONTEND_URL/vuelos/:codigo`. */
  urlVuelo: string;
}

export interface DatosCorreoRecomendaciones {
  nombre: string;
  vuelos: VueloCorreoRecomendaciones[];
  /** `FRONTEND_URL/recomendaciones`. */
  urlRecomendaciones: string;
}

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera',
};

function tarjetaVuelo(v: VueloCorreoRecomendaciones): string {
  const ruta = escaparHtml(`${v.origen} → ${v.destino}`);
  const clase = escaparHtml(NOMBRE_CLASE[v.claseDesde]);
  const precio =
    v.promocion === null
      ? `<strong>${escaparHtml(formatearPesos(v.precioDesde))}</strong>`
      : `<s style="color:#5b6b7a;">${escaparHtml(formatearPesos(v.costoDesde))}</s> <strong>${escaparHtml(formatearPesos(v.precioDesde))}</strong> <span style="color:#0b2a4a;">(${escaparHtml(String(v.promocion))} % de descuento)</span>`;
  return `<div style="border:1px solid #d9e0e6;border-radius:8px;padding:16px;margin:0 0 12px;">
<p style="margin:0 0 4px;font-size:16px;color:#0b2a4a;"><strong>${ruta}</strong></p>
<p style="margin:0 0 4px;">${escaparHtml(v.salida)}</p>
<p style="margin:0 0 8px;">Desde · ${clase}: ${precio}</p>
<p style="margin:0;font-size:14px;"><a href="${escaparHtml(v.urlVuelo)}" style="color:#0b2a4a;">Ver vuelo</a></p>
</div>`;
}

/**
 * Correo de recomendaciones (RC4, RV13, CFG-4): hasta 6 vuelos con ruta, salida
 * con zona, precio «desde» (con promoción, el precio tachado y el porcentaje),
 * enlace a cada vuelo y un botón a `/recomendaciones`. Todo lo que inserta se
 * escapa. No lleva opción de baja (RC4).
 */
export function plantillaRecomendaciones(datos: DatosCorreoRecomendaciones) {
  const titulo = 'Tenemos vuelos recomendados para ti';
  const tarjetas = datos.vuelos.map(tarjetaVuelo).join('\n');
  return {
    asunto: titulo,
    html: `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1b2733;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;padding:32px;border-radius:8px;">
<h1 style="margin:0 0 24px;font-size:22px;color:#0b2a4a;">${escaparHtml(titulo)}</h1>
<p style="margin:0 0 16px;">Hola, ${escaparHtml(datos.nombre)}. Estos vuelos podrían interesarte según tu actividad en Aerolink.</p>
${tarjetas}
<p style="margin:24px 0;"><a href="${escaparHtml(datos.urlRecomendaciones)}" style="background:#0b2a4a;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:4px;">Ver mis recomendaciones</a></p>
<hr style="border:none;border-top:1px solid #d9e0e6;margin:24px 0;">
<p style="margin:0;font-size:13px;color:#5b6b7a;">Aerolink</p>
</div>
</body>
</html>`,
  };
}
