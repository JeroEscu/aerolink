import { plantillaBase } from './base';

export interface DatosCorreoNoticiaCancelacion {
  codigoVuelo: number;
  origen: string;
  destino: string;
  /** Texto de la salida con zona, por ejemplo «Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5». */
  salida: string;
  motivo: string;
  urlNoticias: string;
  urlPerfil: string;
}

/**
 * Correo de la noticia de cancelación por fuerza mayor (P7): ruta, salida,
 * motivo y enlaces a las noticias y al perfil. La plantilla base escapa todo.
 */
export function plantillaNoticiaCancelacion(
  datos: DatosCorreoNoticiaCancelacion,
) {
  const ruta = `${datos.origen} → ${datos.destino}`;
  const titulo = `Vuelo ${datos.codigoVuelo} cancelado por fuerza mayor`;
  return {
    asunto: titulo,
    html: plantillaBase({
      titulo,
      parrafos: [
        `Aerolink canceló el vuelo ${datos.codigoVuelo} (${ruta}).`,
        datos.salida,
        `Motivo: ${datos.motivo}`,
      ],
      enlace: { texto: 'Ver las noticias', url: datos.urlNoticias },
      enlaceSecundario: {
        texto:
          'Recibes este correo porque estás suscrito a las noticias. Puedes quitar la suscripción en tu perfil.',
        url: datos.urlPerfil,
      },
    }),
  };
}
