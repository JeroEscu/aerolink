import { HttpException } from '@nestjs/common';
import { CodigoError } from './codigos-error';

export interface ErrorCampo {
  campo: string;
  mensaje: string;
}

/** Cuerpo único de toda respuesta de error de la API. */
export interface CuerpoError {
  estadoHttp: number;
  codigo: CodigoError;
  mensaje: string;
  errores?: ErrorCampo[];
  ruta: string;
  fecha: string;
}

/** Excepción de negocio: los servicios la lanzan y el filtro la serializa. */
export class ErrorApi extends HttpException {
  constructor(
    readonly estadoHttp: number,
    readonly codigo: CodigoError,
    mensaje: string,
    readonly errores?: ErrorCampo[],
  ) {
    super(mensaje, estadoHttp);
  }
}
