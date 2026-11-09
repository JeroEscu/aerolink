import { plantillaBase } from './base';

export interface DatosCorreoPromocion {
  origen: string;
  destino: string;
  porcentaje: number;
  /** Texto de la salida con zona, por ejemplo «Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5». */
  salida: string;
  urlVuelo: string;
  urlPerfil: string;
}

/**
 * Correo de la noticia de una promoción (P7): porcentaje, ruta, fecha con zona,
 * enlace al vuelo y enlace al perfil para quitar la suscripción. La plantilla
 * base escapa todo lo que inserta.
 */
export function plantillaNoticiaPromocion(datos: DatosCorreoPromocion) {
  const ruta = `${datos.origen} → ${datos.destino}`;
  const titulo = `Promoción del ${datos.porcentaje} %: ${ruta}`;
  return {
    asunto: titulo,
    html: plantillaBase({
      titulo,
      parrafos: [
        `${datos.porcentaje} % de descuento en las dos clases del vuelo ${ruta}.`,
        datos.salida,
      ],
      enlace: { texto: 'Ver el vuelo', url: datos.urlVuelo },
      enlaceSecundario: {
        texto:
          'Recibes este correo porque estás suscrito a las noticias. Puedes quitar la suscripción en tu perfil.',
        url: datos.urlPerfil,
      },
    }),
  };
}
