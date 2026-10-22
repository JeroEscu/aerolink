import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { CODIGOS_ERROR, CodigoError } from './codigos-error';
import { CuerpoError, ErrorApi } from './error-api';

const POR_ESTADO: Record<number, { codigo: CodigoError; mensaje: string }> = {
  400: {
    codigo: CODIGOS_ERROR.VALIDACION,
    mensaje: 'Revisa los datos enviados.',
  },
  401: {
    codigo: CODIGOS_ERROR.NO_AUTENTICADO,
    mensaje: 'Debes iniciar sesión.',
  },
  403: {
    codigo: CODIGOS_ERROR.PROHIBIDO,
    mensaje: 'No tienes permiso para realizar esta acción.',
  },
  404: {
    codigo: CODIGOS_ERROR.NO_ENCONTRADO,
    mensaje: 'No se encontró el recurso solicitado.',
  },
  409: {
    codigo: CODIGOS_ERROR.CONFLICTO,
    mensaje: 'La operación entra en conflicto con el estado actual.',
  },
  413: {
    codigo: CODIGOS_ERROR.CARGA_DEMASIADO_GRANDE,
    mensaje: 'El archivo o los datos enviados superan el tamaño permitido.',
  },
  429: {
    codigo: CODIGOS_ERROR.DEMASIADAS_SOLICITUDES,
    mensaje: 'Demasiadas solicitudes. Intenta de nuevo en un momento.',
  },
};

const ERROR_INTERNO = {
  codigo: CODIGOS_ERROR.ERROR_INTERNO,
  mensaje: 'Ocurrió un error inesperado. Intenta de nuevo más tarde.',
};

/** Estado de errores HTTP que no son HttpException (por ejemplo, JSON mal formado). */
function estadoDeErrorHttp(excepcion: unknown): number | null {
  const e = excepcion as { status?: unknown; statusCode?: unknown };
  const estado = typeof e?.statusCode === 'number' ? e.statusCode : e?.status;
  return typeof estado === 'number' && estado >= 400 && estado < 500
    ? estado
    : null;
}

/** Filtro global: todo error de la API sale con el mismo cuerpo. */
@Catch()
export class FiltroErrores implements ExceptionFilter {
  private readonly logger = new Logger(FiltroErrores.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(excepcion: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const contexto = host.switchToHttp();
    const peticion = contexto.getRequest<unknown>();

    const { estadoHttp, codigo, mensaje, errores } = this.traducir(excepcion);

    const url = String(httpAdapter.getRequestUrl(peticion));
    const cuerpo: CuerpoError = {
      estadoHttp,
      codigo,
      mensaje,
      ...(errores ? { errores } : {}),
      // Sin la cadena de consulta: puede llevar tokens.
      ruta: url.split('?')[0],
      fecha: new Date().toISOString(),
    };
    httpAdapter.reply(contexto.getResponse(), cuerpo, estadoHttp);
  }

  private traducir(excepcion: unknown) {
    if (excepcion instanceof ErrorApi) {
      return {
        estadoHttp: excepcion.estadoHttp,
        codigo: excepcion.codigo,
        mensaje: excepcion.message,
        errores: excepcion.errores,
      };
    }

    const estado =
      excepcion instanceof HttpException
        ? excepcion.getStatus()
        : estadoDeErrorHttp(excepcion);

    if (estado !== null && estado < 500) {
      const base = POR_ESTADO[estado] ?? POR_ESTADO[400];
      return { estadoHttp: estado, ...base, errores: undefined };
    }

    // Detalle solo en el registro del servidor; nunca en la respuesta.
    this.logger.error(
      excepcion instanceof Error ? excepcion.stack : String(excepcion),
    );
    return { estadoHttp: 500, ...ERROR_INTERNO, errores: undefined };
  }
}
