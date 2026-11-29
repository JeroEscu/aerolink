import { Inject, Injectable } from '@nestjs/common';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import {
  BusquedaVuelosService,
  MENSAJE_DESTINO_IGUAL_ORIGEN,
} from '../vuelos/busqueda-vuelos.service';
import { limiteHorizonte } from '../vuelos/dominio/horizonte';
import {
  BuscarVuelosDto,
  OrdenBusqueda,
} from '../vuelos/dto/buscar-vuelos.dto';
import type { ResultadoBusquedaDto } from '../vuelos/dto/pagina-busqueda.dto';
import { CiudadesService } from '../vuelos/ciudades.service';
import { CHATBOT_MAX_VUELOS } from './constantes-chatbot';
import { CiudadChatbot, ciudadPorNombre, leerAtajo } from './dominio/atajo';
import { leerFecha } from './dominio/fecha-chatbot';
import { INTERPRETADOR, type Interpretador } from './dominio/interpretador';
import { normalizarTexto } from './dominio/normalizar';
import {
  contieneExclusion,
  respuestaDeBoton,
  respuestaDeTema,
  respuestaExcepcion,
  TEMA_DE_BOTON,
} from './dominio/temas';
import {
  ciudadNoEncontrada,
  encabezadoResultados,
  preguntaDestino,
  preguntaFecha,
  sinResultados,
  textoPlano,
} from './dominio/textos-busqueda';
import { MENSAJE_FECHA_NO_ENTENDIDA } from './dominio/fecha-chatbot';
import type { MensajeChatbotDto } from './dto/mensaje-chatbot.dto';
import {
  Accion,
  Bloque,
  BusquedaRespuesta,
  CodigoTema,
  PasoBusqueda,
  RespuestaChatbotDto,
  TemaRespuesta,
  VueloChatbotDto,
} from './dto/respuesta-chatbot.dto';

/** Contexto de la búsqueda ya resuelto contra el catálogo de ciudades. */
interface Contexto {
  paso: PasoBusqueda;
  origen?: CiudadChatbot;
  destino?: CiudadChatbot;
}

const MENSAJE_OMITIR_FUERA_DE_FECHA =
  'Solo puedes omitir la fecha cuando el asistente te la pregunta.';
const MENSAJE_CIUDAD_INEXISTENTE = 'La ciudad no existe.';

/** Palabras que equivalen a «Omitir fecha» en el paso FECHA (plan §4.2). */
const TEXTOS_OMITIR = new Set([
  'omitir',
  'omitir fecha',
  'sin fecha',
  'cualquier fecha',
  'no importa',
]);

const ACCIONES_FECHA: Accion[] = [{ tipo: 'OMITIR_FECHA' }];
const VOLVER: Accion[] = [{ tipo: 'VOLVER_AL_MENU' }];

function respuesta(
  tema: TemaRespuesta,
  bloques: Bloque[],
  acciones: Accion[],
  busqueda: BusquedaRespuesta | null = null,
  vuelos: VueloChatbotDto[] = [],
): RespuestaChatbotDto {
  return { tema, bloques, acciones, busqueda, vuelos };
}

function errorCampo(campo: string, mensaje: string): ErrorApi {
  const errores: ErrorCampo[] = [{ campo, mensaje }];
  return new ErrorApi(
    400,
    CODIGOS_ERROR.VALIDACION,
    MENSAJE_VALIDACION,
    errores,
  );
}

/**
 * Asistente por reglas (CU-29, HU-26). Cada petición se responde por sí sola:
 * no guarda nada en el servidor (CB4) y no hace operaciones (CB3). Recibe
 * `esCliente`, nunca el usuario: la búsqueda se hace siempre sin usuario, así
 * que nunca escribe en `BUSQUEDA` (RV12).
 */
@Injectable()
export class ChatbotService {
  constructor(
    private readonly busqueda: BusquedaVuelosService,
    private readonly ciudades: CiudadesService,
    @Inject(INTERPRETADOR) private readonly interpretador: Interpretador,
  ) {}

  /**
   * @throws ErrorApi 400 si el contexto de la búsqueda no es coherente o
   *   «Omitir fecha» llega fuera del paso FECHA.
   */
  async responder(
    dto: MensajeChatbotDto,
    esCliente: boolean,
    ahora: Date = new Date(),
  ): Promise<RespuestaChatbotDto> {
    const ciudades = await this.ciudades.listar();
    const contexto = this.resolverContexto(dto.busqueda, ciudades);

    // 1. Botón.
    if (dto.boton) {
      if (dto.boton === 'BUSCAR_VUELOS') {
        return this.iniciarBusqueda(esCliente);
      }
      const r = respuestaDeBoton(dto.boton, esCliente);
      return respuesta(TEMA_DE_BOTON[dto.boton], r.bloques, r.acciones);
    }

    // 2. Omitir fecha.
    if (dto.omitirFecha) {
      if (contexto?.paso !== 'FECHA' || !contexto.origen || !contexto.destino) {
        throw errorCampo('omitirFecha', MENSAJE_OMITIR_FUERA_DE_FECHA);
      }
      return this.buscar(contexto.origen, contexto.destino, undefined, ahora);
    }

    // 3. Texto.
    return this.responderTexto(
      (dto.texto ?? '').trim(),
      esCliente,
      contexto,
      ciudades,
      ahora,
    );
  }

  private async responderTexto(
    escrito: string,
    esCliente: boolean,
    contexto: Contexto | undefined,
    ciudades: CiudadChatbot[],
    ahora: Date,
  ): Promise<RespuestaChatbotDto> {
    const texto = normalizarTexto(escrito);

    // 3.1. Atajo, en cualquier paso o fuera de la búsqueda. Como se busca
    // dentro de cualquier frase, una palabra de exclusión (8.3) gana sobre él.
    const atajo = contieneExclusion(texto)
      ? null
      : leerAtajo(escrito, ciudades, ahora);
    if (atajo) {
      if (atajo.origen.id === atajo.destino.id) {
        return this.mismoOrigenYDestino(atajo.origen);
      }
      if (atajo.errorFecha) {
        return this.pedirFecha(atajo.origen, atajo.destino, atajo.errorFecha);
      }
      return this.buscar(atajo.origen, atajo.destino, atajo.fecha, ahora);
    }

    // 3.2. Paso ORIGEN o DESTINO: el texto es exactamente una ciudad.
    if (contexto?.paso === 'ORIGEN' || contexto?.paso === 'DESTINO') {
      const ciudad = ciudadPorNombre(texto, ciudades);
      if (ciudad && contexto.paso === 'ORIGEN') {
        return this.pedirDestino(ciudad);
      }
      if (ciudad && contexto.origen) {
        return ciudad.id === contexto.origen.id
          ? this.mismoOrigenYDestino(contexto.origen)
          : this.pedirFecha(contexto.origen, ciudad);
      }
    }

    // 3.3. Paso FECHA: omitir, o una fecha. Un texto que no es fecha sigue su camino.
    if (contexto?.paso === 'FECHA' && contexto.origen && contexto.destino) {
      if (TEXTOS_OMITIR.has(texto)) {
        return this.buscar(contexto.origen, contexto.destino, undefined, ahora);
      }
      const fecha = leerFecha(texto, ahora);
      if ('fecha' in fecha) {
        return this.buscar(
          contexto.origen,
          contexto.destino,
          fecha.fecha,
          ahora,
        );
      }
      if (fecha.motivo !== 'FORMATO') {
        return this.pedirFecha(contexto.origen, contexto.destino, fecha.error);
      }
    }

    // 3.4. Exclusiones: abandonan la búsqueda y dan la excepción.
    if (contieneExclusion(texto)) {
      return this.excepcion(esCliente);
    }

    // 3.5. Tema: abandona la búsqueda (el de buscar vuelos la reinicia).
    const tema = this.interpretador.interpretar(texto);
    if (tema === 'BUSCAR_VUELOS') {
      return this.iniciarBusqueda(esCliente);
    }
    if (tema !== 'FUERA_DE_ALCANCE') {
      return this.deTema(tema, esCliente);
    }

    // 3.6. Dentro de un paso, sin tema: se repite la pregunta.
    if (contexto?.paso === 'ORIGEN') {
      return respuesta('BUSQUEDA', [ciudadNoEncontrada(escrito)], [], {
        paso: 'ORIGEN',
      });
    }
    if (contexto?.paso === 'DESTINO') {
      return respuesta('BUSQUEDA', [ciudadNoEncontrada(escrito)], [], {
        paso: 'DESTINO',
        origen: contexto.origen,
      });
    }
    if (contexto?.paso === 'FECHA' && contexto.origen && contexto.destino) {
      return this.pedirFecha(
        contexto.origen,
        contexto.destino,
        MENSAJE_FECHA_NO_ENTENDIDA,
      );
    }

    // 3.7. Fuera de la búsqueda, sin tema.
    return this.excepcion(esCliente);
  }

  private deTema(tema: CodigoTema, esCliente: boolean): RespuestaChatbotDto {
    const r = respuestaDeTema(tema, esCliente);
    return respuesta(tema, r.bloques, r.acciones);
  }

  private excepcion(esCliente: boolean): RespuestaChatbotDto {
    const r = respuestaExcepcion(esCliente);
    return respuesta('FUERA_DE_ALCANCE', r.bloques, r.acciones);
  }

  private iniciarBusqueda(esCliente: boolean): RespuestaChatbotDto {
    const r = respuestaDeTema('BUSCAR_VUELOS', esCliente);
    return respuesta('BUSCAR_VUELOS', r.bloques, r.acciones, {
      paso: 'ORIGEN',
    });
  }

  private pedirDestino(origen: CiudadChatbot): RespuestaChatbotDto {
    return respuesta('BUSQUEDA', [preguntaDestino()], [], {
      paso: 'DESTINO',
      origen,
    });
  }

  private mismoOrigenYDestino(origen: CiudadChatbot): RespuestaChatbotDto {
    return respuesta(
      'BUSQUEDA',
      [textoPlano(MENSAJE_DESTINO_IGUAL_ORIGEN)],
      [],
      {
        paso: 'DESTINO',
        origen,
      },
    );
  }

  /** Pregunta la fecha; con `error`, antes del mensaje de por qué no sirvió la anterior. */
  private pedirFecha(
    origen: CiudadChatbot,
    destino: CiudadChatbot,
    error?: string,
  ): RespuestaChatbotDto {
    const bloques = error ? [textoPlano(error)] : [preguntaFecha()];
    return respuesta('BUSQUEDA', bloques, ACCIONES_FECHA, {
      paso: 'FECHA',
      origen,
      destino,
    });
  }

  /**
   * Hasta 5 vuelos del origen al destino, por salida. Con fecha, ese día (hora
   * local del origen, M2); sin ella, los próximos dentro del horizonte (U13).
   * El segundo argumento de `buscar` es siempre `undefined`: así no se guarda
   * en `BUSQUEDA` ni siquiera para un cliente con sesión (RV12).
   */
  private async buscar(
    origen: CiudadChatbot,
    destino: CiudadChatbot,
    fecha: string | undefined,
    ahora: Date,
  ): Promise<RespuestaChatbotDto> {
    const consulta: BuscarVuelosDto = {
      origen: origen.id,
      destino: destino.id,
      fechaDesde: fecha,
      fechaHasta: fecha ?? limiteHorizonte(ahora),
      pasajeros: 1,
      orden: OrdenBusqueda.SALIDA,
      pagina: 1,
      tamano: CHATBOT_MAX_VUELOS,
    };
    const pagina = await this.busqueda.buscar(consulta, undefined, ahora);

    if (pagina.elementos.length === 0) {
      return respuesta(
        'BUSQUEDA',
        [sinResultados(origen.nombre, destino.nombre, fecha)],
        [{ tipo: 'BUSCAR_DE_NUEVO' }, ...VOLVER],
      );
    }
    return respuesta(
      'BUSQUEDA',
      [encabezadoResultados(origen.nombre, destino.nombre, fecha)],
      VOLVER,
      null,
      pagina.elementos.slice(0, CHATBOT_MAX_VUELOS).map(aVuelo),
    );
  }

  /**
   * Comprueba el contexto que manda el navegador: las ciudades que el paso
   * exige existen y el destino es distinto del origen.
   */
  private resolverContexto(
    busqueda: MensajeChatbotDto['busqueda'] | null,
    ciudades: CiudadChatbot[],
  ): Contexto | undefined {
    if (!busqueda) {
      return undefined;
    }
    const buscar = (id: string | undefined, campo: string) => {
      const ciudad = ciudades.find((c) => c.id === id?.toLowerCase());
      if (!ciudad) {
        throw errorCampo(campo, MENSAJE_CIUDAD_INEXISTENTE);
      }
      return { id: ciudad.id, nombre: ciudad.nombre };
    };
    const contexto: Contexto = { paso: busqueda.paso };
    if (busqueda.paso !== 'ORIGEN') {
      contexto.origen = buscar(busqueda.origen, 'busqueda.origen');
    }
    if (busqueda.paso === 'FECHA') {
      contexto.destino = buscar(busqueda.destino, 'busqueda.destino');
      if (contexto.origen?.id === contexto.destino.id) {
        throw errorCampo('busqueda.destino', MENSAJE_DESTINO_IGUAL_ORIGEN);
      }
    }
    return contexto;
  }
}

/** Precio final de económica si tiene cupo; si no, el de primera (como los destacados). */
function aVuelo(v: ResultadoBusquedaDto): VueloChatbotDto {
  const { ECONOMICA: economica, PRIMERA: primera } = v.clases;
  return {
    codigo: v.codigo,
    tipo: v.tipo as VueloChatbotDto['tipo'],
    origen: v.origen,
    destino: v.destino,
    salida: v.salida,
    precioDesde: economica.cupos > 0 ? economica.precio : primera.precio,
  };
}
