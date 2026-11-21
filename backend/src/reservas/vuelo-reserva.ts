import { EntityManager } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { precioVueloSql } from '../vuelos/dominio/precio';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { VueloReservaDto } from './dto/cotizacion.dto';

/** Fila de un vuelo con ciudades, zonas y precios con promoción, para las pantallas de reserva. */
export interface FilaVueloReserva {
  codigo_vuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  llegada: Date;
  duracion_minutos: number;
  origen: string;
  zona_origen: string;
  destino: string;
  zona_destino: string;
  promocion: number | null;
  /** Costo de la clase sin promoción, dígitos enteros (DAT-3). */
  costo_economica: string;
  costo_primera: string;
  precio_economica: string;
  precio_primera: string;
}

/**
 * Datos de varios vuelos en una sola consulta (sin N+1). El precio sale de
 * `precioVueloSql`, el único lugar de la fórmula (P1 a P3).
 */
export async function consultarVuelosReserva(
  manager: EntityManager,
  codigos: number[],
): Promise<Map<number, FilaVueloReserva>> {
  const filas: FilaVueloReserva[] = await manager.query(
    `SELECT v.codigo_vuelo, v.tipo, v.estado, v.salida, v.llegada, v.duracion_minutos,
            o.nombre AS origen, o.zona_horaria AS zona_origen,
            d.nombre AS destino, d.zona_horaria AS zona_destino,
            trunc(v.costo_economica)::text AS costo_economica,
            trunc(v.costo_primera)::text AS costo_primera,
            ${precioVueloSql('v')}
     FROM vuelo v
     JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
     JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
     WHERE v.codigo_vuelo = ANY($1)`,
    [codigos],
  );
  return new Map(filas.map((f) => [f.codigo_vuelo, f]));
}

/** Datos del vuelo para las pantallas, con las horas en la zona de cada ciudad (M2). */
export function aVueloReservaDto(f: FilaVueloReserva): VueloReservaDto {
  return {
    codigo: f.codigo_vuelo,
    tipo: f.tipo,
    origen: f.origen,
    destino: f.destino,
    salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
    llegada: horaVuelo(new Date(f.llegada), f.zona_destino, f.destino),
    duracionMinutos: f.duracion_minutos,
  };
}
