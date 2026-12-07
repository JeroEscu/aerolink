import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { formatoPesos } from '../../finanzas/dominio/formato-pesos';
import { limiteHorizonte } from '../../vuelos/dominio/horizonte';
import {
  BuscarVuelosDto,
  OrdenBusqueda,
} from '../../vuelos/dto/buscar-vuelos.dto';
import { CHATBOT_MAX_VUELOS } from '../constantes-chatbot';
import type { CriteriosVerTodos } from '../dto/respuesta-chatbot.dto';
import type { CiudadChatbot } from './atajo';
import type { Lectura } from './lector/lector-busqueda';

/**
 * Lo que el chatbot busca: ruta (sin ciudad es «cualquiera»), fechas, hora,
 * precio y demás filtros. Las búsquedas guiada y en texto libre se arman con
 * la misma forma; de ella salen la consulta, «Ver todos» y el encabezado.
 */
export interface ConsultaChatbot {
  origen?: CiudadChatbot;
  destino?: CiudadChatbot;
  /** `AAAA-MM-DD`; sin fecha, ausentes. */
  fechaDesde?: string;
  fechaHasta?: string;
  horaDesde?: string;
  horaHasta?: string;
  precioMinimo?: number;
  precioMaximo?: number;
  clase?: Clase;
  tipo?: TipoVuelo;
  duracionMaxima?: number;
  codigo?: number;
  /** `PRECIO_ASC` si pidió «barato»; si no, por salida. */
  barato: boolean;
  /** Pidió «ida y vuelta»: se busca solo la ida. */
  idaYVuelta: boolean;
}

/** Búsqueda guiada: origen, destino y, si la hay, una fecha. */
export function consultaGuiada(
  origen: CiudadChatbot | undefined,
  destino: CiudadChatbot | undefined,
  fecha?: string,
): ConsultaChatbot {
  return {
    origen,
    destino,
    fechaDesde: fecha,
    fechaHasta: fecha,
    barato: false,
    idaYVuelta: false,
  };
}

/**
 * Consulta de lo que leyó el lector. Origen y destino que la frase no trae se
 * toman de `ruta` (el origen y el destino del paso de la búsqueda guiada). Una
 * consulta que la búsqueda pública rechazaría nunca llega a ella: una hora
 * final anterior a la inicial o un mínimo mayor que el máximo se descartan.
 */
export function consultaDeLectura(
  lectura: Lectura,
  ruta: { origen?: CiudadChatbot; destino?: CiudadChatbot } = {},
): ConsultaChatbot {
  const { fechas } = lectura;
  const consulta: ConsultaChatbot = {
    origen: lectura.ruta.origen ?? ruta.origen,
    destino: lectura.ruta.destino ?? ruta.destino,
    barato: lectura.barato,
    idaYVuelta: lectura.idaYVuelta,
    clase: lectura.clase,
    tipo: lectura.tipo,
    duracionMaxima: lectura.duracionMaxima,
    codigo: lectura.codigo,
  };
  if (fechas && 'desde' in fechas) {
    consulta.fechaDesde = fechas.desde;
    consulta.fechaHasta = fechas.hasta;
  }
  const { horaDesde, horaHasta, precioMinimo, precioMaximo } = lectura;
  if (!(horaDesde && horaHasta && horaDesde > horaHasta)) {
    consulta.horaDesde = horaDesde;
    consulta.horaHasta = horaHasta;
  }
  if (!(
    precioMinimo !== undefined &&
    precioMaximo !== undefined &&
    precioMinimo > precioMaximo
  )) {
    consulta.precioMinimo = precioMinimo;
    consulta.precioMaximo = precioMaximo;
  }
  return consulta;
}

/**
 * Consulta de la búsqueda pública. Siempre 1 pasajero y la primera página de
 * `CHATBOT_MAX_VUELOS`; sin fecha, los próximos hasta el horizonte.
 */
export function aBuscarVuelos(
  consulta: ConsultaChatbot,
  ahora: Date,
): BuscarVuelosDto {
  const dto: BuscarVuelosDto = {
    origen: consulta.origen?.id,
    destino: consulta.destino?.id,
    fechaDesde: consulta.fechaDesde,
    fechaHasta: consulta.fechaHasta ?? limiteHorizonte(ahora),
    pasajeros: 1,
    orden: consulta.barato ? OrdenBusqueda.PRECIO_ASC : OrdenBusqueda.SALIDA,
    pagina: 1,
    tamano: CHATBOT_MAX_VUELOS,
  };
  const opcionales = {
    horaDesde: consulta.horaDesde,
    horaHasta: consulta.horaHasta,
    precioMinimo: consulta.precioMinimo,
    precioMaximo: consulta.precioMaximo,
    clase: consulta.clase,
    tipo: consulta.tipo,
    duracionMaxima: consulta.duracionMaxima,
    codigo: consulta.codigo,
  };
  return Object.assign(
    dto,
    Object.fromEntries(
      Object.entries(opcionales).filter(([, valor]) => valor !== undefined),
    ),
  );
}

/** Los criterios de «Ver todos en Buscar vuelos»: solo los que se usaron. */
export function criteriosVerTodos(
  consulta: ConsultaChatbot,
): CriteriosVerTodos {
  const criterios: CriteriosVerTodos = {
    origen: consulta.origen?.id,
    destino: consulta.destino?.id,
    fechaDesde: consulta.fechaDesde,
    fechaHasta: consulta.fechaHasta,
    horaDesde: consulta.horaDesde,
    horaHasta: consulta.horaHasta,
    precioMinimo: consulta.precioMinimo,
    precioMaximo: consulta.precioMaximo,
    clase: consulta.clase,
    tipo: consulta.tipo,
    duracionMaxima: consulta.duracionMaxima,
    codigo: consulta.codigo,
    orden: consulta.barato ? 'PRECIO_ASC' : undefined,
  };
  return Object.fromEntries(
    Object.entries(criterios).filter(([, valor]) => valor !== undefined),
  );
}

/** `AAAA-MM-DD` → `dd/mm/aaaa`. */
export function formatoFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${anio}`;
}

/** « de Pereira a Madrid», « desde Pereira», « a Madrid» o nada. */
export function describirRuta(consulta: ConsultaChatbot): string {
  const { origen, destino } = consulta;
  if (origen && destino) {
    return ` de ${origen.nombre} a ${destino.nombre}`;
  }
  if (origen) {
    return ` desde ${origen.nombre}`;
  }
  return destino ? ` a ${destino.nombre}` : '';
}

/** « el 12/12/2026», « del 12/12/2026 al 15/12/2026» o nada. */
export function describirFecha(consulta: ConsultaChatbot): string {
  const { fechaDesde, fechaHasta } = consulta;
  if (!fechaDesde || !fechaHasta) {
    return '';
  }
  return fechaDesde === fechaHasta
    ? ` el ${formatoFecha(fechaDesde)}`
    : ` del ${formatoFecha(fechaDesde)} al ${formatoFecha(fechaHasta)}`;
}

const pesos = (valor: number) => `$${formatoPesos(valor)}`;

/**
 * Las partes de la línea «Con: …», en este orden: hora, precio, clase, tipo,
 * duración, código y orden. Vacío si no hay más filtros que la ruta y la fecha.
 */
export function describirFiltros(consulta: ConsultaChatbot): string[] {
  const partes: string[] = [];
  const { horaDesde, horaHasta, precioMinimo, precioMaximo } = consulta;
  if (horaDesde && horaHasta) {
    partes.push(`salida de ${horaDesde} a ${horaHasta}`);
  } else if (horaDesde) {
    partes.push(`salida desde las ${horaDesde}`);
  } else if (horaHasta) {
    partes.push(`salida hasta las ${horaHasta}`);
  }
  if (precioMinimo !== undefined && precioMaximo !== undefined) {
    partes.push(`desde ${pesos(precioMinimo)} hasta ${pesos(precioMaximo)}`);
  } else if (precioMinimo !== undefined) {
    partes.push(`desde ${pesos(precioMinimo)}`);
  } else if (precioMaximo !== undefined) {
    partes.push(`hasta ${pesos(precioMaximo)}`);
  }
  if (consulta.clase) {
    partes.push(consulta.clase === Clase.PRIMERA ? 'Primera' : 'Económica');
  }
  if (consulta.tipo) {
    partes.push(
      consulta.tipo === TipoVuelo.NACIONAL ? 'Nacional' : 'Internacional',
    );
  }
  if (consulta.duracionMaxima !== undefined) {
    partes.push(`máximo ${consulta.duracionMaxima} h`);
  }
  if (consulta.codigo !== undefined) {
    partes.push(`vuelo ${consulta.codigo}`);
  }
  if (consulta.barato) {
    partes.push('primero los más baratos');
  }
  return partes;
}
