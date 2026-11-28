import { EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoReserva } from '../common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { HoraVuelo, horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { etiquetaSilla } from './dominio/cabina';
import {
  DatosCompraCheckin,
  EstadoCheckinCompra,
  estadoCheckinCompra,
  estadoCheckinViajero,
  motivoNoElegible,
  OrigenCheckin,
  ventanaCheckin,
} from './dominio/elegibilidad';
import type {
  EstadoResumenCheckin,
  ViajeroCheckinDto,
} from './dto/resumen-check-in.dto';

/** Un tiquete de la compra, con lo que necesita el check-in. */
export interface TiqueteCheckin {
  idTiquete: string;
  idViajero: string;
  nombre: string;
  documento: string;
  clase: Clase;
  idSilla: string | null;
  /** `silla.numero`; nulo si no tiene silla. */
  numeroSilla: number | null;
  cambioSillaUsado: boolean;
  /** Tiene un `CHECKIN` CONFIRMADO. */
  hecho: boolean;
}

/** La reserva, su vuelo y sus tiquetes, leídos con el `manager` de quien llama. */
export interface CompraCheckin {
  idReserva: string;
  codigoReserva: string;
  estadoReserva: EstadoReserva;
  idCliente: string;
  pagada: boolean;
  codigoVuelo: number;
  estadoVuelo: EstadoVuelo;
  tipoVuelo: TipoVuelo;
  salida: Date;
  llegada: Date;
  duracionMinutos: number;
  origen: OrigenCheckin;
  destino: { ciudad: string; zona: string };
  clase: Clase;
  tiquetes: TiqueteCheckin[];
}

interface FilaCompra {
  id_reserva: string;
  codigo_reserva: string;
  estado: EstadoReserva;
  id_cliente: string;
  fecha_pago: Date | null;
  codigo_vuelo: number;
  estado_vuelo: EstadoVuelo;
  tipo: TipoVuelo;
  salida: Date;
  llegada: Date;
  duracion_minutos: number;
  origen: string;
  zona_origen: string;
  destino: string;
  zona_destino: string;
}

interface FilaTiquete {
  id_tiquete: string;
  id_viajero: string;
  nombres: string;
  apellidos: string;
  documento: string;
  clase: Clase;
  id_silla: string | null;
  numero_silla: number | null;
  cambio_silla_usado: boolean;
  hecho: boolean;
}

/**
 * Lee una reserva con su vuelo y sus tiquetes (una consulta cada uno, sin N+1).
 * `null` si no existe o no tiene tiquetes (un ítem del carrito).
 */
export async function cargarCompraCheckin(
  manager: EntityManager,
  idReserva: string,
): Promise<CompraCheckin | null> {
  const filas: FilaCompra[] = await manager.query(
    `SELECT r.id_reserva, r.codigo_reserva, r.estado, r.id_cliente, r.fecha_pago,
            v.codigo_vuelo, v.estado AS estado_vuelo, v.tipo, v.salida, v.llegada,
            v.duracion_minutos, o.nombre AS origen, o.zona_horaria AS zona_origen,
            d.nombre AS destino, d.zona_horaria AS zona_destino
     FROM reserva r
     JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
     JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
     JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
     WHERE r.id_reserva = $1`,
    [idReserva],
  );
  if (filas.length === 0) {
    return null;
  }
  const f = filas[0];
  const tiquetes: FilaTiquete[] = await manager.query(
    `SELECT t.id_tiquete, t.id_viajero, vj.nombres, vj.apellidos, vj.documento, t.clase,
            t.id_silla, s.numero AS numero_silla, t.cambio_silla_usado,
            EXISTS (SELECT 1 FROM checkin c
                    WHERE c.id_tiquete = t.id_tiquete AND c.estado = 'CONFIRMADO') AS hecho
     FROM tiquete t
     JOIN viajero vj ON vj.id_viajero = t.id_viajero
     LEFT JOIN silla s ON s.id_silla = t.id_silla
     WHERE t.id_reserva = $1
     ORDER BY vj.nombres, vj.apellidos, t.id_tiquete`,
    [idReserva],
  );
  if (tiquetes.length === 0) {
    return null;
  }
  return {
    idReserva: f.id_reserva,
    codigoReserva: f.codigo_reserva,
    estadoReserva: f.estado,
    idCliente: f.id_cliente,
    pagada: f.fecha_pago !== null,
    codigoVuelo: f.codigo_vuelo,
    estadoVuelo: f.estado_vuelo,
    tipoVuelo: f.tipo,
    salida: new Date(f.salida),
    llegada: new Date(f.llegada),
    duracionMinutos: f.duracion_minutos,
    origen: { ciudad: f.origen, zona: f.zona_origen },
    destino: { ciudad: f.destino, zona: f.zona_destino },
    clase: tiquetes[0].clase,
    tiquetes: tiquetes.map((t) => ({
      idTiquete: t.id_tiquete,
      idViajero: t.id_viajero,
      nombre: `${t.nombres} ${t.apellidos}`,
      documento: t.documento,
      clase: t.clase,
      idSilla: t.id_silla,
      numeroSilla: t.numero_silla,
      cambioSillaUsado: t.cambio_silla_usado,
      hecho: t.hecho,
    })),
  };
}

/** Estado del check-in de la compra con la regla única de CK2 (`todosHechos` incluido). */
export function estadoDeLaCompra(
  compra: CompraCheckin,
  ahora: Date,
): EstadoCheckinCompra {
  const datos: DatosCompraCheckin = {
    estadoReserva: compra.estadoReserva,
    pagada: compra.pagada,
    estadoVuelo: compra.estadoVuelo,
    tipoVuelo: compra.tipoVuelo,
    salida: compra.salida,
    todosHechos: compra.tiquetes.every((t) => t.hecho),
  };
  return estadoCheckinCompra(datos, ahora);
}

/** Motivo de un estado que no admite check-in (CK2, CK7), con la zona del origen. */
export function motivoDeLaCompra(
  compra: CompraCheckin,
  estado: EstadoCheckinCompra,
): string | null {
  return motivoNoElegible(estado, {
    salida: compra.salida,
    tipoVuelo: compra.tipoVuelo,
    origen: compra.origen,
  });
}

/** Etiqueta de la silla («14C») o `null`. */
export function sillaDe(
  compra: Pick<CompraCheckin, 'tipoVuelo'>,
  t: Pick<TiqueteCheckin, 'numeroSilla'>,
): string | null {
  return t.numeroSilla === null
    ? null
    : etiquetaSilla(compra.tipoVuelo, t.numeroSilla);
}

/** Los viajeros de la compra para la API (solo nombre, estado, motivo y silla). */
export function viajerosCheckin(
  compra: CompraCheckin,
  estado: EstadoCheckinCompra,
): ViajeroCheckinDto[] {
  const motivo = motivoDeLaCompra(compra, estado);
  return compra.tiquetes.map((t) => {
    const estadoViajero = estadoCheckinViajero(estado, t.hecho);
    return {
      idTiquete: t.idTiquete,
      nombre: t.nombre,
      estado: estadoViajero,
      motivo: estadoViajero === 'NO_ELEGIBLE' ? motivo : null,
      silla: sillaDe(compra, t),
      cambioSillaUsado: t.cambioSillaUsado,
    };
  });
}

/** Apertura y cierre de la ventana en la zona del origen. */
export function ventanaEnOrigen(compra: CompraCheckin): {
  apertura: HoraVuelo;
  cierre: HoraVuelo;
} {
  const { apertura, cierre } = ventanaCheckin(compra.salida, compra.tipoVuelo);
  return {
    apertura: horaVuelo(apertura, compra.origen.zona, compra.origen.ciudad),
    cierre: horaVuelo(cierre, compra.origen.zona, compra.origen.ciudad),
  };
}

/** Estados que llegan al resumen (los otros dos se responden con 409). */
export function esEstadoDeResumen(
  estado: EstadoCheckinCompra,
): estado is EstadoResumenCheckin {
  return estado !== 'SIN_PAGAR' && estado !== 'RESERVA_CANCELADA';
}
