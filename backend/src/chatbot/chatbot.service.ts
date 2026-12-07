import { Inject, Injectable } from '@nestjs/common';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import {
  BusquedaVuelosService,
  MENSAJE_DESTINO_IGUAL_ORIGEN,
} from '../vuelos/busqueda-vuelos.service';
import type { ResultadoBusquedaDto } from '../vuelos/dto/pagina-busqueda.dto';
import { CiudadesService } from '../vuelos/ciudades.service';
import { CHATBOT_MAX_VUELOS } from './constantes-chatbot';
import { CiudadChatbot, ciudadPorNombre } from './dominio/atajo';
import {
  aBuscarVuelos,
  consultaDeLectura,
  consultaGuiada,
  criteriosVerTodos,
  type ConsultaChatbot,
} from './dominio/consulta-chatbot';
import { INTERPRETADOR, type Interpretador } from './dominio/interpretador';
import {
  debeBuscar,
  leerBusqueda,
  type Lectura,
} from './dominio/lector/lector-busqueda';
import { normalizarTexto } from './dominio/normalizar';
import {
  respuestaDeBoton,
  respuestaDeTema,
  respuestaExcepcion,
  temaPrioritario,
  TEMA_DE_BOTON,
} from './dominio/temas';
import {
  bloquesResultados,
  bloquesSinResultados,
  ciudadNoEncontrada,
  MENSAJE_FECHA_OBLIGATORIA,
  preguntaDestino,
  preguntaFecha,
  textoPlano,
} from './dominio/textos-busqueda';
import { MENSAJE_FECHA_NO_ENTENDIDA } from './dominio/fecha-chatbot';
import type { MensajeChatbotDto } from './dto/mensaje-chatbot.dto';
import {
  Accion,
  Bloque,
  BusquedaRespuesta,
  CodigoTema,
  CUALQUIER_CIUDAD,
  CUALQUIERA,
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

/** Frases que equivalen a elegir «Cualquier ciudad» (ya normalizadas). */
const TEXTOS_CUALQUIER_CIUDAD = new Set([
  'cualquier ciudad',
  'cualquiera',
  'cualquier origen',
  'cualquier destino',
]);

const esCualquiera = (c: CiudadChatbot | undefined): boolean =>
  c?.id === CUALQUIERA;
/** La ciudad, o `undefined` si es «Cualquier ciudad» (no filtra). */
const concreta = (c: CiudadChatbot | undefined): CiudadChatbot | undefined =>
  esCualquiera(c) ? undefined : c;

/** El mensaje sin la invitación a «Omitir fecha», para cuando esa acción no se ofrece. */
const sinOmitir = (mensaje: string): string =>
  mensaje.replace(/,? o elige «Omitir fecha»/, '');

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
      if (esCualquiera(contexto.origen) && esCualquiera(contexto.destino)) {
        throw errorCampo('omitirFecha', MENSAJE_FECHA_OBLIGATORIA);
      }
      return this.buscar(
        consultaGuiada(concreta(contexto.origen), concreta(contexto.destino)),
        ahora,
      );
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

    // 3.1. Paso ORIGEN o DESTINO: el texto es exactamente una ciudad.
    if (contexto?.paso === 'ORIGEN' || contexto?.paso === 'DESTINO') {
      const ciudad = TEXTOS_CUALQUIER_CIUDAD.has(texto)
        ? CUALQUIER_CIUDAD
        : ciudadPorNombre(texto, ciudades);
      if (ciudad && contexto.paso === 'ORIGEN') {
        return this.pedirDestino(ciudad);
      }
      if (ciudad && contexto.origen) {
        return ciudad.id === contexto.origen.id && !esCualquiera(ciudad)
          ? this.mismoOrigenYDestino(contexto.origen)
          : this.pedirFecha(contexto.origen, ciudad);
      }
    }

    // 3.2. Lo que gana a cualquier búsqueda y a los demás temas: abandona la
    // búsqueda guiada y da la excepción.
    const prioritario = temaPrioritario(texto);
    if (prioritario) {
      return prioritario === 'FUERA_DE_ALCANCE'
        ? this.excepcion(esCliente)
        : this.deTema(prioritario, esCliente);
    }

    // 3.3. Búsqueda en texto libre, y en el paso FECHA la fecha o el rango
    // (con los demás filtros de la frase) para el origen y el destino del paso.
    const lectura = leerBusqueda(escrito, ciudades, ahora);
    const propiaRuta = Boolean(lectura.ruta.origen ?? lectura.ruta.destino);
    if (contexto?.paso === 'FECHA' && contexto.origen && !propiaRuta) {
      const { origen, destino } = contexto;
      if (destino) {
        if (TEXTOS_OMITIR.has(texto)) {
          return esCualquiera(origen) && esCualquiera(destino)
            ? this.pedirFecha(origen, destino, MENSAJE_FECHA_OBLIGATORIA)
            : this.buscar(
                consultaGuiada(concreta(origen), concreta(destino)),
                ahora,
              );
        }
        const { fechas } = lectura;
        if (fechas && 'desde' in fechas) {
          return this.buscar(
            consultaDeLectura(lectura, {
              origen: concreta(origen),
              destino: concreta(destino),
            }),
            ahora,
          );
        }
        if (fechas && fechas.motivo !== 'FORMATO') {
          return this.pedirFecha(origen, destino, fechas.error);
        }
      }
    } else if (debeBuscar(lectura)) {
      return this.buscarTextoLibre(lectura, ahora);
    }

    // 3.4. Tema: abandona la búsqueda (el de buscar vuelos la reinicia).
    const tema = this.interpretador.interpretar(texto);
    if (tema === 'BUSCAR_VUELOS') {
      return this.iniciarBusqueda(esCliente);
    }
    if (tema !== 'FUERA_DE_ALCANCE') {
      return this.deTema(tema, esCliente);
    }

    // 3.5. Dentro de un paso, sin tema: se repite la pregunta.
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

    // 3.6. Fuera de la búsqueda, sin tema.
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
    const obligatoria = esCualquiera(origen) && esCualquiera(destino);
    const bloques = error
      ? [textoPlano(obligatoria ? sinOmitir(error) : error)]
      : [preguntaFecha(obligatoria)];
    return respuesta('BUSQUEDA', bloques, obligatoria ? [] : ACCIONES_FECHA, {
      paso: 'FECHA',
      origen,
      destino,
    });
  }

  /**
   * Una búsqueda escrita en texto libre: con origen y destino iguales, el
   * mensaje de siempre; con una fecha que no sirve, el motivo (con origen y
   * destino concretos, en el paso FECHA para elegir otra); si no, busca.
   */
  private buscarTextoLibre(
    lectura: Lectura,
    ahora: Date,
  ): Promise<RespuestaChatbotDto> | RespuestaChatbotDto {
    const { origen, destino } = lectura.ruta;
    if (origen && destino && origen.id === destino.id) {
      return this.mismoOrigenYDestino(origen);
    }
    const { fechas } = lectura;
    if (fechas && 'error' in fechas) {
      return origen && destino
        ? this.pedirFecha(origen, destino, fechas.error)
        : respuesta('BUSQUEDA', [textoPlano(fechas.error)], VOLVER);
    }
    return this.buscar(consultaDeLectura(lectura), ahora);
  }

  /**
   * Hasta 5 vuelos que cumplen la consulta, por salida (o del más barato al
   * más caro si pidió «barato»). Con fecha, ese día o rango (hora local del
   * origen); sin ella, los próximos dentro del horizonte. El segundo
   * argumento de `buscar` es siempre `undefined`: así no se guarda en
   * `BUSQUEDA` ni siquiera para un cliente con sesión.
   */
  private async buscar(
    consulta: ConsultaChatbot,
    ahora: Date,
  ): Promise<RespuestaChatbotDto> {
    let elementos: ResultadoBusquedaDto[] = [];
    try {
      const pagina = await this.busqueda.buscar(
        aBuscarVuelos(consulta, ahora),
        undefined,
        ahora,
      );
      elementos = pagina.elementos.slice(0, CHATBOT_MAX_VUELOS);
    } catch (e) {
      // El lector ya evita las consultas que la búsqueda rechaza; esto es una defensa.
      if (!(e instanceof ErrorApi && e.estadoHttp === 400)) {
        throw e;
      }
    }

    if (elementos.length === 0) {
      return respuesta('BUSQUEDA', bloquesSinResultados(consulta), [
        { tipo: 'BUSCAR_DE_NUEVO' },
        ...VOLVER,
      ]);
    }
    return respuesta(
      'BUSQUEDA',
      bloquesResultados(consulta),
      [
        { tipo: 'VER_TODOS', criterios: criteriosVerTodos(consulta) },
        ...VOLVER,
      ],
      null,
      elementos.map(aVuelo),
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
      if (id === CUALQUIERA) {
        return { ...CUALQUIER_CIUDAD };
      }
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
      if (
        contexto.origen?.id === contexto.destino.id &&
        !esCualquiera(contexto.destino)
      ) {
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
