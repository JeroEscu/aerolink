import { plantillaBase } from './base';

export interface DatosCorreoNoticia {
  origen: string;
  destino: string;
  /** Texto de la salida con zona, por ejemplo «Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5». */
  salida: string;
  /** Contenido de «Desde $ X». */
  desde: string;
  urlVuelo: string;
  urlPerfil: string;
}

/**
 * Correo de la noticia de un vuelo nuevo (P7): título, ruta, fecha con zona,
 * enlace al vuelo y enlace al perfil para quitar la suscripción. La plantilla
 * base escapa todo lo que inserta.
 */
export function plantillaNoticia(datos: DatosCorreoNoticia) {
  const ruta = `${datos.origen} → ${datos.destino}`;
  return {
    asunto: `Nuevo vuelo: ${ruta}`,
    html: plantillaBase({
      titulo: `Nuevo vuelo: ${ruta}`,
      parrafos: [
        `Ya puedes consultar el vuelo ${ruta}.`,
        datos.salida,
        datos.desde,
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
